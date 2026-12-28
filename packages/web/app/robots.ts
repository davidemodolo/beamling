import type { MetadataRoute } from "next";

/** Only the public pages are indexable. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/chat/", "/limits", "/onboarding", "/api/"] },
  };
}
