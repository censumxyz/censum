"use client";

import { useState } from "react";
import { encodeAbiParameters } from "viem";
import { explorerAddress } from "@/config/brand";
import { PARAMS } from "@/config/contracts";
import { useWallet } from "@/components/wallet/WalletProvider";
import { useWalletModal } from "@/components/wallet/WalletButton";
import { explain, waitForReceipt } from "@/lib/client";
import bytecode from "@/lib/contracts/bytecode.json";

const GENESIS = {
  type: "tuple[]",
  components: [
    { name: "pool", type: "address" },
    { name: "kind", type: "uint8" },
    { name: "feed", type: "address" },
    { name: "twapSecs", type: "uint32" },
    { name: "maxFeedAge", type: "uint32" },
  ],
} as const;

/** Constructor calldata for CensumRecorder with the connected wallet as curator. */
export function constructorArgs(curator: `0x${string}`) {
  return encodeAbiParameters(
    [{ type: "address" }, { type: "address" }, { type: "address" }, { type: "address" }, GENESIS],
    [PARAMS.usdg, PARAMS.v3Factory, PARAMS.v2Factory, curator, PARAMS.genesis.map((g) => ({ pool: g.pool as `0x${string}`, kind: g.kind, feed: g.feed as `0x${string}`, twapSecs: g.twapSecs, maxFeedAge: g.maxFeedAge }))],
  );
}

export function DeployPanel() {
  const w = useWallet();
  const modal = useWalletModal();
  const [msg, setMsg] = useState("");
  const [addr, setAddr] = useState<string | null>(null);
  async function deploy() {
    if (!w.address) return modal.open();
    try {
      const data = (bytecode as { CensumRecorder: string }).CensumRecorder + constructorArgs(w.address as `0x${string}`).slice(2);
      setMsg("Estimating gas…");
      const hash = await w.sendTransaction({ data });
      setMsg(`Sent ${hash}. Waiting for the block…`);
      const r = await waitForReceipt(hash, 300_000);
      setAddr(r.contractAddress);
      setMsg(r.ok ? `Deployed in block ${r.blockNumber}, tx ${hash}` : `Failed on chain, tx ${hash}`);
    } catch (e) {
      setMsg(explain(e));
    }
  }
  return (
    <div className="mt-6 grid gap-3">
      <button type="button" className="cs-btn cs-btn-light justify-self-start" onClick={deploy} data-testid="deploy-btn">
        {w.address ? "Deploy CensumRecorder (you become curator)" : "Connect a wallet"}
      </button>
      {msg ? <p className="text-[14px] text-white/70" data-testid="deploy-status">{msg}</p> : null}
      {addr ? (
        <a className="cs-link cs-mono" href={explorerAddress(addr)} target="_blank" rel="noreferrer" data-testid="deploy-address">
          {addr}
        </a>
      ) : null}
    </div>
  );
}
