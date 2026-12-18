/*
 * The CENSUM mark: the owner's artwork (public/brand/censum-mark.webp, written by scripts/make-assets.mjs --from) used as a CSS
 * mask, so it follows currentColor and reads on dark and on light surfaces.
 */
const MASK = "url(/brand/censum-mark.webp) center / contain no-repeat";
export function Mark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block shrink-0 ${className}`}
      style={{ width: size, height: size, backgroundColor: "currentColor", mask: MASK, WebkitMask: MASK }}
    />
  );
}
