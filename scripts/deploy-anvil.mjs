#!/usr/bin/env node
// Local chain only: deploys CensumRecorder to an anvil node that forks Robinhood Chain (anvil --chain-id 4663 --fork-url …),
// with the mainnet constructor arguments (keeper/routes.json = src/config ROUTES; factories from src/config/chainfacts.ts), the
// anvil dev account 0 as curator, and prints address, tx, block and gas as JSON. Refuses any RPC that is not on localhost.
//   node scripts/deploy-anvil.mjs http://127.0.0.1:7301
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "node:fs";

const url = process.argv[2] ?? "http://127.0.0.1:7301";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
const KEY0 = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // anvil's public dev key, printed by anvil itself
const chain = { id: 4663, name: "anvil-4663", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [url] } } };
const account = privateKeyToAccount(KEY0);
const pub = createPublicClient({ chain, transport: http(url) });
const wallet = createWalletClient({ chain, transport: http(url), account });
const art = JSON.parse(readFileSync(new URL("../src/lib/contracts/bytecode.json", import.meta.url)));
const abi = JSON.parse(readFileSync(new URL("../src/lib/contracts/recorder-abi.json", import.meta.url)));
const cfg = JSON.parse(readFileSync(new URL("../keeper/routes.json", import.meta.url)));
const facts = readFileSync(new URL("../src/config/chainfacts.ts", import.meta.url), "utf8");
const pick = (k) => new RegExp(`export const ${k} = "(0x[0-9a-f]{40})"`).exec(facts)[1];
const genesis = cfg.routes.map((r) => ({ pool: r.pool, kind: r.kind === "v3" ? 1 : 2, feed: cfg.feeds[r.feed], twapSecs: r.twapSecs, maxFeedAge: r.maxFeedAge }));
const args = [cfg.usdg, pick("V3_FACTORY"), pick("V2_FACTORY"), account.address, genesis];

const hash = await wallet.deployContract({ abi, bytecode: art.CensumRecorder, args });
const r = await pub.waitForTransactionReceipt({ hash });
if (r.status !== "success") throw new Error("deploy failed");
console.log(JSON.stringify({ recorder: r.contractAddress.toLowerCase(), deployTx: hash, deployBlock: Number(r.blockNumber), deployGas: Number(r.gasUsed), curator: account.address }));
