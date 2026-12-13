#!/usr/bin/env node
/*
 * CENSUM keeper: writes a reading for every CensumRecorder route about every 15 minutes, from a wallet the team controls.
 * Run by the owner on their own server; nothing on the website starts it.
 *
 *   node keeper/keeper.mjs --dry-run          one pass, nothing sent, no key needed
 *   node keeper/keeper.mjs --once             one pass, sends the transactions that would pass
 *   node keeper/keeper.mjs                    loops forever (CENSUM_KEEPER_INTERVAL_SEC, default 900)
 *
 * Environment (names only; values never live in this repository):
 *   CENSUM_RECORDER            CensumRecorder address (0x + 40 hex). Without it, --dry-run checks the genesis routes against
 *                              mainnet directly (pool history, feed age, USDG held): the same conditions record() enforces.
 *   CENSUM_KEEPER_KEY_PATH     path to a file holding the keeper wallet's private key (0x + 64 hex, nothing else). Read only
 *                              when sending. The key is never printed or logged. Keep the file chmod 600.
 *   CENSUM_RPC_URL             optional, default https://rpc.mainnet.chain.robinhood.com
 *   CENSUM_KEEPER_INTERVAL_SEC optional, default 900
 *
 * Every pass: for each pool, skip it if nextAt(pool) is in the future; otherwise simulate record(pool) with eth_call and only
 * send when the simulation passes (gas = estimate + 30%, EIP-1559 fees from the latest base fee). One JSON line per action.
 */
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, decodeErrorResult, defineChain, encodeFunctionData, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const ABI = JSON.parse(readFileSync(here("../src/lib/contracts/recorder-abi.json"), "utf8"));
const CFG = JSON.parse(readFileSync(here("./routes.json"), "utf8"));

const args = new Set(process.argv.slice(2));
const DRY = args.has("--dry-run");
const ONCE = args.has("--once") || DRY;
const RPC = process.env.CENSUM_RPC_URL || "https://rpc.mainnet.chain.robinhood.com";
const RECORDER = process.env.CENSUM_RECORDER || "";
const INTERVAL = Math.max(300, Number(process.env.CENSUM_KEEPER_INTERVAL_SEC || 900));
if (RECORDER && !/^0x[0-9a-fA-F]{40}$/.test(RECORDER)) throw new Error("CENSUM_RECORDER must be 0x + 40 hex");

const chain = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC, { retryCount: 2, retryDelay: 1500 }) });
const out = (o) => console.log(JSON.stringify({ at: new Date().toISOString(), ...o }));

const FEED_ABI = [{ type: "function", name: "latestRoundData", stateMutability: "view", inputs: [], outputs: [{ type: "uint80" }, { type: "int256" }, { type: "uint256" }, { type: "uint256" }, { type: "uint80" }] }];
const V3_ABI = [{ type: "function", name: "observe", stateMutability: "view", inputs: [{ type: "uint32[]" }], outputs: [{ type: "int56[]" }, { type: "uint160[]" }] }];
const ERC20_ABI = [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }];

function account() {
  const path = process.env.CENSUM_KEEPER_KEY_PATH;
  if (!path) throw new Error("CENSUM_KEEPER_KEY_PATH is not set (path to the key file)");
  const mode = statSync(path).mode & 0o077;
  if (mode) out({ warn: "key file is readable by group or others; chmod 600 it" });
  const key = readFileSync(path, "utf8").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("key file must hold 0x + 64 hex and nothing else");
  return privateKeyToAccount(key);
}

function reason(e) {
  const data = e?.cause?.data ?? e?.data ?? e?.cause?.cause?.data;
  if (typeof data === "string" && data.length >= 10) {
    try {
      return decodeErrorResult({ abi: ABI, data }).errorName;
    } catch {
      /* not ours */
    }
  }
  return (e?.shortMessage || e?.message || "failed").split("\n")[0].slice(0, 160);
}

/** Pre-deploy check of the genesis routes on mainnet: the conditions record() enforces, read directly. */
async function preDeployCheck() {
  const blk = await pub.getBlock();
  const now = Number(blk.timestamp);
  for (const r of CFG.routes) {
    const res = { pool: r.pool, label: r.label, kind: r.kind };
    try {
      const f = await pub.readContract({ address: CFG.feeds[r.feed], abi: FEED_ABI, functionName: "latestRoundData" });
      res.feedAgeSec = now - Number(f[3]);
      res.feedOk = f[1] > 0n && res.feedAgeSec <= r.maxFeedAge;
      res.usdgHeld = (await pub.readContract({ address: CFG.usdg, abi: ERC20_ABI, functionName: "balanceOf", args: [r.pool] })).toString();
      if (r.kind === "v3") {
        await pub.readContract({ address: r.pool, abi: V3_ABI, functionName: "observe", args: [[r.twapSecs, 0]] });
        res.historyOk = true;
      } else res.historyOk = "first record() stores the checkpoint; a reading follows 15 min later";
      res.wouldPass = res.feedOk && res.usdgHeld !== "0" && res.historyOk !== false;
    } catch (e) {
      res.error = reason(e);
      res.wouldPass = false;
    }
    out({ dryRun: true, recorder: "not deployed", ...res });
  }
}

async function pass(acct) {
  const pools = await pub.readContract({ address: RECORDER, abi: ABI, functionName: "pools" });
  const blk = await pub.getBlock();
  const now = Number(blk.timestamp);
  for (const pool of pools) {
    const next = Number(await pub.readContract({ address: RECORDER, abi: ABI, functionName: "nextAt", args: [pool] }));
    if (next > now) {
      out({ pool, skip: "too soon", nextAt: next });
      continue;
    }
    const data = encodeFunctionData({ abi: ABI, functionName: "record", args: [pool] });
    let sim;
    try {
      sim = await pub.call({ account: acct?.address, to: RECORDER, data });
    } catch (e) {
      out({ pool, skip: reason(e) });
      continue;
    }
    if (DRY || !acct) {
      out({ pool, dryRun: true, wouldPass: true, result: sim.data });
      continue;
    }
    try {
      const gas = await pub.estimateGas({ account: acct.address, to: RECORDER, data });
      const base = (await pub.getBlock()).baseFeePerGas ?? (await pub.getGasPrice());
      const prio = 1_000_000n;
      const wallet = createWalletClient({ account: acct, chain, transport: http(RPC) });
      const hash = await wallet.sendTransaction({ to: RECORDER, data, gas: (gas * 130n) / 100n, maxPriorityFeePerGas: prio, maxFeePerGas: base * 2n + prio > 50_000_000n ? base * 2n + prio : 50_000_000n });
      const rc = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
      out({ pool, sent: hash, status: rc.status, gasUsed: rc.gasUsed.toString(), block: Number(rc.blockNumber) });
    } catch (e) {
      out({ pool, error: reason(e) });
    }
  }
}

async function main() {
  if (!RECORDER) {
    if (!DRY) throw new Error("CENSUM_RECORDER is not set; only --dry-run works before deployment");
    await preDeployCheck();
    return;
  }
  const acct = DRY ? null : account();
  if (acct) out({ keeper: acct.address, recorder: RECORDER, intervalSec: INTERVAL });
  for (;;) {
    try {
      await pass(acct);
    } catch (e) {
      out({ error: reason(e) });
    }
    if (ONCE) return;
    await new Promise((r) => setTimeout(r, INTERVAL * 1000));
  }
}

main().catch((e) => {
  out({ fatal: reason(e) });
  process.exit(1);
});
