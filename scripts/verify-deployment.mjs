#!/usr/bin/env node
// Checks a CensumRecorder deployment against this repository, using only the chain:
//   node scripts/verify-deployment.mjs --recorder 0x… --tx 0x…
// 1. chain id is 4663; 2. the creation transaction carries this repository's compiled CensumRecorder bytecode followed by
// constructor arguments, and created exactly that address; 3. the arguments equal the site's configuration (USDG, the Uniswap v3
// and v2 factories, the five genesis routes in keeper/routes.json) and read back from the contract; 4. the deployed runtime code
// equals what this repository's creation code produces with the same arguments (eth_call of the creation code); 5. the fixed
// parameters (10 minute gap, 0.25% move, 48 h timelock) read back; 6. every route answers peek() (v3) or has its checkpoint
// state readable (v2).
// RPC: VERIFY_RPC_URL if set (any URL), otherwise the official Robinhood Chain RPC resolved over DNS-over-HTTPS.
// Exit code 0 only when every check passes.
import { readFileSync } from "node:fs";
import { decodeAbiParameters, decodeFunctionResult, encodeFunctionData, getAddress } from "viem";
import { rpc as rhRpc } from "./rhrpc.mjs";

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, v, i, all) => (v.startsWith("--") ? [...acc, [v.slice(2), all[i + 1]]] : acc), []));
const URL_ = process.env.VERIFY_RPC_URL;
const rpc = URL_
  ? async (method, params = []) => {
      const r = await fetch(URL_, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }).then((x) => x.json());
      if (r.error) throw new Error(r.error.message);
      return r.result;
    }
  : rhRpc;
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/recorder-abi.json", import.meta.url)));
const cfg = JSON.parse(readFileSync(new URL("../keeper/routes.json", import.meta.url)));
const facts = readFileSync(new URL("../src/config/chainfacts.ts", import.meta.url), "utf8");
const pick = (k) => new RegExp(`export const ${k} = "(0x[0-9a-f]{40})"`).exec(facts)[1];
const want = { usdg: cfg.usdg, v3: pick("V3_FACTORY"), v2: pick("V2_FACTORY") };
const ctor = abi.find((x) => x.type === "constructor").inputs;

let failed = 0;
const check = (label, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
};
const recorder = args.recorder && getAddress(args.recorder);
if (!recorder || !args.tx) {
  console.log("usage: verify-deployment.mjs --recorder 0x… --tx 0x…");
  process.exit(2);
}
const read = async (fn, a = []) => decodeFunctionResult({ abi, functionName: fn, data: await rpc("eth_call", [{ to: recorder, data: encodeFunctionData({ abi, functionName: fn, args: a }) }, "latest"]) });

const chainId = Number(BigInt(await rpc("eth_chainId")));
check("chain id 4663 (Robinhood Chain)", chainId === 4663, `got ${chainId}`);
const deployed = ((await rpc("eth_getCode", [recorder, "latest"])) ?? "0x").toLowerCase();
check("CensumRecorder has code", deployed.length > 2);
const tx = await rpc("eth_getTransactionByHash", [args.tx]);
const rc = await rpc("eth_getTransactionReceipt", [args.tx]);
check("creation tx created this address", !!rc && rc.status === "0x1" && rc.contractAddress && getAddress(rc.contractAddress) === recorder, rc?.contractAddress ?? "no receipt");
const code = art.CensumRecorder.toLowerCase();
const input = (tx?.input ?? "").toLowerCase();
check("creation bytecode equals this repository's CensumRecorder", input.startsWith(code), `${(code.length - 2) / 2} bytes compiled`);
if (input.startsWith(code)) {
  const [usdg, v3, v2, curator, genesis] = decodeAbiParameters(ctor, `0x${input.slice(code.length)}`);
  check("USDG and factories equal the site's", usdg.toLowerCase() === want.usdg && v3.toLowerCase() === want.v3 && v2.toLowerCase() === want.v2, `${usdg} ${v3} ${v2}`);
  const same =
    genesis.length === cfg.routes.length &&
    genesis.every((g, i) => {
      const r = cfg.routes[i];
      return g.pool.toLowerCase() === r.pool && Number(g.kind) === (r.kind === "v3" ? 1 : 2) && g.feed.toLowerCase() === cfg.feeds[r.feed] && Number(g.twapSecs) === r.twapSecs && Number(g.maxFeedAge) === r.maxFeedAge;
    });
  check("genesis routes equal keeper/routes.json (= the site's ROUTES)", same, `${genesis.length} routes, curator ${curator}`);
  // First at the block before the deployment. The public RPC keeps only recent state, so for an older deployment the same code is
  // run on the current state instead: the runtime it returns depends on the arguments, not on the block.
  const run = (tag) => rpc("eth_call", [{ data: input }, tag]).catch(() => null);
  const runtime = ((rc && (await run(`0x${(Number(BigInt(rc.blockNumber)) - 1).toString(16)}`))) || (await run("latest")))?.toLowerCase();
  check("deployed runtime equals this repository's creation code run with the same arguments", runtime === deployed, runtime ? `${(runtime.length - 2) / 2} bytes` : "eth_call of the creation code failed");
}
check("USDG / V3_FACTORY / V2_FACTORY read back", String(await read("USDG")).toLowerCase() === want.usdg && String(await read("V3_FACTORY")).toLowerCase() === want.v3 && String(await read("V2_FACTORY")).toLowerCase() === want.v2);
check(
  "MIN_GAP 600 s, MOVE_BPS 25, TIMELOCK 48 h, MAX_POOLS 24",
  Number(await read("MIN_GAP")) === 600 && Number(await read("MOVE_BPS")) === 25 && Number(await read("TIMELOCK")) === 172800 && Number(await read("MAX_POOLS")) === 24,
);
const pools = (await read("pools")).map((p) => p.toLowerCase());
check("pool list starts with the genesis routes", cfg.routes.every((r, i) => pools[i] === r.pool), `${pools.length} pools`);
for (const r of cfg.routes) {
  if (r.kind === "v3") {
    const out = await read("peek", [r.pool]).catch(() => null);
    const p = out ? Number(out[0]) : null;
    check(`peek ${r.label}`, p !== null && p > 1e6 && p < 1e10, p === null ? "reverted" : `$${(p / 1e8).toFixed(4)}`);
  } else {
    const c = await read("checkpoint", [r.pool]).catch(() => null);
    check(`checkpoint readable ${r.label}`, c !== null, c ? `at ${c[1]}` : "reverted");
  }
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
process.exit(failed ? 1 : 0);
