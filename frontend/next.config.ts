import type { NextConfig } from "next";

const backendOrigin = (process.env.BACKEND_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");

// The backend allows a provider request to run for OPENROUTER_TIMEOUT_SECONDS
// (90s by default). Next's rewrite proxy cuts the response off at 30s unless it
// is raised, which made slow model replies look like failed requests even though
// the scan had already been saved.
const backendProxyTimeoutMs = Number(process.env.BACKEND_PROXY_TIMEOUT_MS ?? "") || 150_000;

// The App Router injects inline bootstrap/hydration scripts, so a nonce would
// require middleware on every request. A production policy can still forbid
// external scripts, objects, framing, and form posts while allowing the
// framework's inline styles and scripts. Development adds HMR's eval and
// websocket allowances and reports violations without blocking local work.
const productionCsp = [
	"default-src 'self'",
	"base-uri 'self'",
	"object-src 'none'",
	"frame-ancestors 'none'",
	"frame-src 'none'",
	"form-action 'self'",
	"img-src 'self' data: blob:",
	"font-src 'self' data:",
	"style-src 'self' 'unsafe-inline'",
	"script-src 'self' 'unsafe-inline'",
	"script-src-attr 'none'",
	"connect-src 'self'",
	"worker-src 'self' blob:",
	"manifest-src 'self'",
].join("; ");
const developmentCsp = productionCsp
	.replace("script-src 'self' 'unsafe-inline'", "script-src 'self' 'unsafe-inline' 'unsafe-eval'")
	.replace("connect-src 'self'", "connect-src 'self' ws: wss:");

const securityHeaders = [
	{ key: "X-Content-Type-Options", value: "nosniff" },
	{ key: "X-Frame-Options", value: "DENY" },
	{ key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
	{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
	{ key: "X-Permitted-Cross-Domain-Policies", value: "none" },
	{ key: "Cross-Origin-Opener-Policy", value: "same-origin" },
	...(process.env.NODE_ENV === "production"
		? [
			{ key: "Content-Security-Policy", value: productionCsp },
			{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
		]
		: [{ key: "Content-Security-Policy-Report-Only", value: developmentCsp }]),
];

const nextConfig: NextConfig = {
	experimental: {
		proxyTimeout: backendProxyTimeoutMs,
	},
	async headers() {
		return [{ source: "/:path*", headers: securityHeaders }];
	},
	async rewrites() {
		return [{
			source: "/api/py/:path*",
			destination: backendOrigin + "/:path*",
		}];
	},
};

export default nextConfig;
