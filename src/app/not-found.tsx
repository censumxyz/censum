import Link from "next/link";

export default function NotFound() {
  return (
    <div className="cs-dark grid min-h-[70vh] place-content-center justify-items-center gap-5 px-4 pb-24 pt-36 text-center">
      <p className="cs-eyebrow">404</p>
      <h1 className="cs-h2">Nothing at this address</h1>
      <p className="max-w-[56ch] text-white/70">This page does not exist. The board lists every pool CENSUM reads.</p>
      <Link href="/board" className="cs-btn cs-btn-light">
        Open the board
      </Link>
    </div>
  );
}
