"use client";

import { useState } from "react";
import { decodeFunctionResult, encodeFunctionData } from "viem";
import { CONTRACTS, recorderLive } from "@/config/contracts";
import { explorerTx } from "@/config/brand";
import { RECORDER_ABI } from "@/lib/abi";
import { ChainError, explain, rpcCall, waitForReceipt } from "@/lib/client";
import { usd8 } from "@/lib/format";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";

/*
 * Write a reading for one pool. "Dry run" asks the chain what record(pool) would do right now (eth_call, nothing sent, no
 * wallet). "Record" sends it from the visitor's wallet: gas is estimated first and the wallet only opens when the call would pass.
 */
export function RecordButton({ pool }: { pool: string }) {
  const w = useWallet();
  const modal = useWalletModal();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [tx, setTx] = useState<string | null>(null);
  const live = recorderLive();
  const data = encodeFunctionData({ abi: RECORDER_ABI, functionName: "record", args: [pool as `0x${string}`] });

  async function dry() {
    setBusy(true);
    setTx(null);
    try {
      const raw = await rpcCall<`0x${string}`>("eth_call", [{ ...(w.address ? { from: w.address } : {}), to: CONTRACTS.recorder, data }, "latest"]);
      const p = decodeFunctionResult({ abi: RECORDER_ABI, functionName: "record", data: raw }) as bigint;
      setMsg(p === 0n ? "Would pass: this call would store the v2 checkpoint only (no reading yet)." : `Would pass: a reading of ${usd8(p, 4)} would be written.`);
    } catch (e) {
      setMsg(e instanceof ChainError && e.data ? `Would be refused: ${explain(e)}` : explain(e));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!w.address) return modal.open();
    setBusy(true);
    setTx(null);
    try {
      setMsg("Estimating gas…");
      const hash = await w.sendTransaction({ to: CONTRACTS.recorder, data });
      setTx(hash);
      setMsg("Sent. Waiting for the block…");
      const r = await waitForReceipt(hash, 180_000);
      setMsg(r.ok ? `Recorded in block ${r.blockNumber.toLocaleString("en-US")}.` : "The transaction failed on chain; nothing was written.");
    } catch (e) {
      setMsg(explain(e));
    } finally {
      setBusy(false);
    }
  }

  if (!live)
    return (
      <p className="text-[14px] leading-6 text-white/65" data-testid="record-off">
        CensumRecorder is not deployed yet, so there is nothing to record into. The numbers on this page are read live from the chain.
      </p>
    );
  return (
    <div className="grid gap-3" data-testid="record">
      <div className="flex flex-wrap gap-3">
        <button type="button" className="cs-btn cs-btn-light" onClick={send} disabled={busy} data-testid="record-btn">
          {w.address ? "Record a reading" : "Connect to record"}
        </button>
        <button type="button" className="cs-btn cs-btn-outline" onClick={dry} disabled={busy} data-testid="dry-btn">
          Dry run (no wallet)
        </button>
      </div>
      {msg ? (
        <p className="text-[14px] text-white/80" role="status" data-testid="record-status">
          {msg}{" "}
          {tx ? (
            <a className="cs-link" href={explorerTx(tx)} target="_blank" rel="noreferrer">
              View transaction
            </a>
          ) : null}
        </p>
      ) : null}
      <p className="text-[12px] text-white/50">You pay the gas and nothing else. No token is needed.</p>
    </div>
  );
}
