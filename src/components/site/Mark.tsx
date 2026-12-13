/*
 * The CENSUM mark: a coin seen edge-on, read by a horizontal line at the one-dollar level. Drawn in currentColor so it works
 * on black and on white. Owner assets can replace it (scripts/apply-owner-assets.mjs writes public/brand/*.webp; the mark in
 * the header stays vector).
 */
export function Mark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="13.5" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="7.2" stroke="currentColor" strokeWidth="1.6" opacity="0.55" />
      <path d="M1.5 16h29" stroke="currentColor" strokeWidth="2.2" />
      <circle cx="16" cy="16" r="2.6" fill="currentColor" />
    </svg>
  );
}
