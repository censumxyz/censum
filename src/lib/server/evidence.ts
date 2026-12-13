import "server-only";
import { EVIDENCE_TXS } from "@/config/contracts";
import { rpcBatch } from "@/lib/feeds/rpc";

export type EvidenceTx = { hash: string; what: string; ok: boolean | null; gasUsed: number | null; block: number | null; feeWei: string | null };

/** Gas, status and fee of each team transaction, read from its receipt now (never typed in). */
export async function evidenceTxs(): Promise<EvidenceTx[]> {
  if (!EVIDENCE_TXS.length) return [];
  const rec = await rpcBatch<{ status: string; gasUsed: string; blockNumber: string; effectiveGasPrice?: string }>(EVIDENCE_TXS.map((t) => ({ method: "eth_getTransactionReceipt", params: [t.hash] }))).catch(() => EVIDENCE_TXS.map(() => null));
  return EVIDENCE_TXS.map((t, i) => {
    const r = rec[i];
    return {
      ...t,
      ok: r ? r.status === "0x1" : null,
      gasUsed: r ? Number(BigInt(r.gasUsed)) : null,
      block: r ? Number(BigInt(r.blockNumber)) : null,
      feeWei: r && r.effectiveGasPrice ? (BigInt(r.gasUsed) * BigInt(r.effectiveGasPrice)).toString() : null,
    };
  });
}
