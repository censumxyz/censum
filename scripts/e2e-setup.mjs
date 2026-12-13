#!/usr/bin/env node
// Local end-to-end only. On an anvil node forking Robinhood Chain (chain id 4663): deploys CensumRecorder with the mainnet
// arguments (scripts/deploy-anvil.mjs) and prints JSON with the address, block, gas and the wallet the browser run uses.
// Refuses any RPC that is not on localhost.
//   node scripts/e2e-setup.mjs http://127.0.0.1:7301 > e2e.json
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const url = process.argv[2] ?? "http://127.0.0.1:7301";
if (!/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url)) throw new Error("local RPC only");
const chainId = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) })
  .then((r) => r.json())
  .then((j) => Number(BigInt(j.result)));
if (chainId !== 4663) throw new Error(`expected chain id 4663, got ${chainId}`);
const d = JSON.parse(execFileSync("node", [fileURLToPath(new URL("./deploy-anvil.mjs", import.meta.url)), url], { encoding: "utf8" }).trim().split("\n").pop());
console.log(
  JSON.stringify({
    ...d,
    anvil: url,
    v3Pool: "0x52e65b17fb6e5ba00ed806f37afcd2daa50271ca",
    v2Pair: "0x8803c117ccae7b5146297876c2a25df135141c4d",
    v4Pool: "0x24107d152f14a76d292123265ae3f3c71f863fc2f4ef7ba49d64e78d28ea379e",
    wallet: "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65",
  }),
);
