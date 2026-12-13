/** Header links (reference layout: plain links + Connect). */
export const NAV = [
  { href: "/board", label: "Board" },
  { href: "/pools", label: "Pools" },
  { href: "/method", label: "Method" },
  { href: "/evidence", label: "Evidence" },
  { href: "/token", label: "Token" },
];

/** Every public route, for the sitemap. /pool/<address> pages are added from the routes list. */
export const SITE_ROUTES = ["/", "/board", "/pools", "/method", "/evidence", "/roadmap", "/token"];
