import Link from "next/link";
import { BRAND, hasGithub } from "@/config/brand";
import { Mark } from "@/components/site/Mark";
import { GithubIcon, XIcon } from "@/components/site/Icons";

export function SiteFooter() {
  return (
    <footer className="cs-dark border-t border-white/10" data-testid="site-footer">
      <div className="cs-wide py-14">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <Link href="/" className="flex items-center gap-3 text-white no-underline">
            <Mark size={36} />
            <span className="text-[32px] font-light tracking-[0.04em]">{BRAND.name}</span>
          </Link>
          <nav className="flex flex-wrap gap-x-6 gap-y-2 text-[15px]" aria-label="Footer">
            <Link className="cs-navlink" href="/method">Method</Link>
            <Link className="cs-navlink" href="/roadmap">Roadmap</Link>
            <Link className="cs-navlink" href="/evidence">Evidence</Link>
            <a className="cs-navlink" href="/api/proof">/api/proof</a>
            <a className="cs-navlink" href="/llms.txt">llms.txt</a>
          </nav>
        </div>
        <p className="mt-10 max-w-[760px] text-[14px] leading-6 text-white/60">
          {BRAND.name} reads public Robinhood Chain pools and Chainlink feeds. A reading is what one USDG bought in a pool, not a statement about the issuer&apos;s
          reserves, and a reading near $1 is not a safety guarantee. Data, not advice.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 text-[14px] text-white/60">
          <span>© 2026 {BRAND.name}</span>
          <div className="flex items-center gap-4">
            {BRAND.hasX ? (
              <a href={BRAND.x} target="_blank" rel="noreferrer" aria-label="X" className="text-white/70 hover:text-white">
                <XIcon size={20} />
              </a>
            ) : null}
            {hasGithub ? (
              <a href={BRAND.github} target="_blank" rel="noreferrer" aria-label="GitHub" className="text-white/70 hover:text-white">
                <GithubIcon size={20} />
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
