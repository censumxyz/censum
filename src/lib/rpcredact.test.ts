import { test } from "node:test";
import assert from "node:assert/strict";

process.env.ROBINHOOD_RPC_URL = "http://127.0.0.1:1";

const answer = (error: Record<string, unknown>) =>
  (async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch;

async function relayed(method: string, error: Record<string, unknown>) {
  const { rpc, RpcError, REVERTED, REFUSED } = await import("./feeds/rpc");
  const real = globalThis.fetch;
  globalThis.fetch = answer(error);
  try {
    const e = await rpc(method, [{}]).then(() => null, (x) => x);
    assert.ok(e instanceof RpcError);
    // The same shape /api/rpc returns to the browser.
    return e.revert && e.message === REVERTED ? { code: 3, message: REVERTED, ...(e.data ? { data: e.data } : {}) } : { code: -32000, message: REFUSED, final: e.revert };
  } finally {
    globalThis.fetch = real;
  }
}

test("a code 3 revert whose message carries a keyed URL returns only the fixed text and its hex data", async () => {
  const out = await relayed("eth_call", { code: 3, message: "execution reverted: https://x.alchemy.com/v2/SECRETKEY123456789012345", data: "0x08c379a0" });
  const s = JSON.stringify(out);
  assert.ok(!s.includes("alchemy") && !s.includes("SECRET"), s);
  assert.deepEqual(out, { code: 3, message: "execution reverted", data: "0x08c379a0" });
});

test("code -32000 with a URL in the message returns the generic text only, final for estimates", async () => {
  const out = await relayed("eth_estimateGas", { code: -32000, message: "insufficient funds at https://x.alchemy.com/v2/SECRETKEY123456789012345" });
  const s = JSON.stringify(out);
  assert.ok(!s.includes("alchemy") && !s.includes("SECRET") && !s.includes("insufficient"), s);
  assert.deepEqual(out, { code: -32000, message: "RPC refused the request", final: true });
});

test("revert data that is not whole-byte hex (or too long) is dropped", async () => {
  for (const data of ["0x08c379a0zz", "0x123", "https://x.alchemy.com/v2/SECRETKEY123456789012345", `0x${"ab".repeat(2049)}`]) {
    const out = await relayed("eth_call", { code: 3, message: "execution reverted", data });
    assert.deepEqual(out, { code: 3, message: "execution reverted" });
  }
});
