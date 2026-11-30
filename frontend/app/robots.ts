import type { MetadataRoute } from "next";

// Stillroom is a private writing tool, not a public site. Keep every route out
// of search indexes; authenticated content must never be crawlable.
export default function robots(): MetadataRoute.Robots {
	return {
		rules: [{ userAgent: "*", disallow: "/" }],
	};
}
