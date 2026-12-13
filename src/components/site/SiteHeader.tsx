"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BRAND } from "@/config/brand";
import { NAV } from "@/config/nav";
import { Mark } from "@/components/site/Mark";
import { CloseIcon, MenuIcon } from "@/components/site/Icons";
import { NavWallet } from "@/components/wallet/WalletButton";

/* Fixed 72 px bar: transparent over the hero, black 90% + blur once the page scrolls (reference header). */
export function SiteHeader() {
  const path = usePathname();
  const [solid, setSolid] = useState(false);
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path; // closes on navigation
  useEffect(() => {
    const on = () => setSolid(window.scrollY > 8 || path !== "/");
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [path]);
  return (
    <header className={`cs-nav ${solid || open ? "solid" : ""}`} data-testid="site-header">
      <div className="flex min-w-0 items-center gap-10">
        <Link href="/" className="flex shrink-0 items-center gap-2.5 text-white no-underline" aria-label={`${BRAND.name} home`}>
          <Mark size={32} />
          <span className="text-[20px] font-medium leading-7 tracking-[0.06em]">{BRAND.name}</span>
        </Link>
        <nav className="hidden items-center gap-7 lg:flex" aria-label="Main">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="cs-navlink" aria-current={path === n.href || path.startsWith(`${n.href}/`) ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <NavWallet />
        <button type="button" className="cs-round text-white lg:hidden" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpenAt(open ? null : path)} data-testid="menu-btn">
          {open ? <CloseIcon size={18} /> : <MenuIcon size={18} />}
        </button>
      </div>
      {open ? (
        <nav className="absolute inset-x-0 top-[72px] grid gap-1 border-t border-white/10 bg-black/95 px-4 pb-6 pt-3 lg:hidden" aria-label="Mobile">
          {[...NAV, { href: "/roadmap", label: "Roadmap" }].map((n) => (
            <Link key={n.href} href={n.href} className="cs-navlink py-2 text-[18px]">
              {n.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  );
}
