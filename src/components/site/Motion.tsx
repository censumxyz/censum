"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/*
 * Scroll reveal (MOTION-1-1.txt: opacity 0 -> 1, translateY 16 -> 0, 1 s cubic-bezier(.22,1,.36,1)). Elements opt in with
 * data-reveal and an optional data-delay in ms. Content is only hidden when the boot script added the "js" class (motion
 * allowed, tab visible), and it is revealed at once if the tab becomes hidden.
 */
export function Motion() {
  const path = usePathname();
  useEffect(() => {
    (window as unknown as { __csMotion?: boolean }).__csMotion = true;
    const root = document.documentElement;
    const all = () => Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]:not(.on)"));
    if (!root.classList.contains("js") || !("IntersectionObserver" in window)) {
      all().forEach((e) => e.classList.add("on"));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const el = e.target as HTMLElement;
          const d = Number(el.dataset.delay ?? 0);
          if (d) el.style.transitionDelay = `${d}ms`;
          el.classList.add("on");
          io.unobserve(el);
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.05 },
    );
    const watch = () => all().forEach((e) => io.observe(e));
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    const hide = () => {
      if (document.visibilityState === "hidden") all().forEach((e) => e.classList.add("on"));
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      io.disconnect();
      mo.disconnect();
      document.removeEventListener("visibilitychange", hide);
    };
  }, [path]);
  return null;
}
