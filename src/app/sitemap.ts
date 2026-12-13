import type { MetadataRoute } from "next";
import { BRAND } from "@/config/brand";
import { ROUTES } from "@/config/chainfacts";
import { SITE_ROUTES } from "@/config/nav";

export default function sitemap(): MetadataRoute.Sitemap {
  return [...SITE_ROUTES, ...ROUTES.map((r) => `/pool/${r.pool}`)].map((p) => ({ url: `${BRAND.url}${p === "/" ? "" : p}` }));
}
