"use client";

import { useEffect, useState } from "react";

/* The reference's rotating bold word: every 3 s the word blurs out and the next blurs in (1 s each). Still under reduced motion. */
export function RotWord({ words }: { words: string[] }) {
  const [i, setI] = useState(0);
  const [out, setOut] = useState(false);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t2: ReturnType<typeof setTimeout>;
    const t = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      setOut(true);
      t2 = setTimeout(() => {
        setI((v) => (v + 1) % words.length);
        setOut(false);
      }, 1000);
    }, 3200);
    return () => {
      clearInterval(t);
      clearTimeout(t2);
    };
  }, [words.length]);
  return (
    <span className="cs-rot" data-testid="rot-word">
      <span className={out ? "out" : ""} aria-live="off">
        {words[i]}
      </span>
    </span>
  );
}
