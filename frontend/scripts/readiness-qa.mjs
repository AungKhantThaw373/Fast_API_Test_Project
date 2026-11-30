// Production-readiness shell QA. Run against `next start`, not `next dev`.
// Checks the custom error surfaces, private robots policy, security headers,
// landmarks, skip link, legal pages, and mobile reflow.
import { chromium } from "playwright";

const WEB = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const EMAIL = "demo@stillroom.local";
const PASSWORD = "correct horse battery";

function assert(condition, message) {
	if (!condition) throw new Error(message);
	console.log(`PASS ${message}`);
}

async function main() {
	const browser = await chromium.launch();
	const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
	const errors = [];
	page.on("pageerror", (error) => errors.push(String(error)));
	page.on("console", (message) => {
		if (message.type() === "error" && !/Failed to load resource|favicon/.test(message.text())) errors.push(message.text());
	});
	try {
		const robots = await fetch(`${WEB}/robots.txt`);
		assert(robots.status === 200, "robots.txt is served");
		assert(/Disallow:\s*\/\s*$/m.test(await robots.text()), "robots.txt keeps the private app out of crawlers");

		const loginResponse = await fetch(`${WEB}/login`);
		const loginHtml = await loginResponse.text();
		assert(loginResponse.headers.get("x-content-type-options") === "nosniff", "login sends nosniff");
		assert(loginResponse.headers.get("x-frame-options") === "DENY", "login refuses framing");
		const csp = loginResponse.headers.get("content-security-policy") ?? "";
		assert(csp.includes("object-src 'none'") && csp.includes("frame-ancestors 'none'"), "login enforces a content security policy");
		assert(!loginResponse.headers.get("content-security-policy-report-only"), "the production policy is enforced, not report-only");
		assert(loginResponse.headers.get("strict-transport-security")?.includes("max-age=31536000"), "login sends HSTS for TLS deployments");
		assert(loginHtml.includes("noindex") && loginHtml.includes("nofollow"), "pages carry a noindex robots directive");

		await page.goto(`${WEB}/login`);
		assert(await page.locator("h1").count() === 1, "login has one page heading");
		assert(await page.getByRole("link", { name: "Privacy" }).isVisible(), "login links to the privacy note");
		assert(await page.getByRole("link", { name: "Accessibility" }).isVisible(), "login links to the accessibility statement");

		const missing = await page.goto(`${WEB}/this-page-does-not-exist-${Date.now()}`);
		assert(missing?.status() === 404, "an unknown route returns HTTP 404");
		assert(await page.getByRole("heading", { name: "This page is not in the story." }).isVisible(), "the custom not-found page explains the missing route");

		await page.goto(`${WEB}/privacy`);
		assert(await page.getByRole("heading", { name: "Your pages, and where they live." }).isVisible(), "privacy note renders");
		assert(await page.getByRole("heading", { name: "Cookies and browser storage" }).isVisible(), "privacy note explains essential storage");
		assert(await page.locator("main").count() === 1, "privacy page has one main landmark");

		await page.goto(`${WEB}/accessibility`);
		assert(await page.getByRole("heading", { name: "A writing desk more people can reach." }).isVisible(), "accessibility statement renders");
		assert(await page.getByRole("heading", { name: "Known limitations" }).isVisible(), "accessibility statement names its limits");

		await page.setViewportSize({ width: 375, height: 812 });
		await page.goto(`${WEB}/privacy`);
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		assert(overflow <= 1, "the privacy page reflows without horizontal overflow at 375 px");
		await page.setViewportSize({ width: 1280, height: 900 });

		await page.goto(`${WEB}/login`);
		await page.getByLabel("Email").fill(EMAIL);
		await page.getByLabel("Password").fill(PASSWORD);
		await page.getByRole("button", { name: "Sign in" }).click();
		await page.waitForURL(/dashboard/, { timeout: 20_000 });
		await page.locator("#new-story-title").waitFor();
		assert(await page.locator("main").count() === 1, "dashboard has one main landmark");

		await page.keyboard.press("Tab");
		assert(await page.evaluate(() => document.activeElement?.textContent?.trim()) === "Skip to content", "the skip link is the first keyboard stop");
		await page.keyboard.press("Enter");
		await page.waitForTimeout(150);
		assert(await page.evaluate(() => document.activeElement?.id) === "main-content", "the skip link moves focus into the page");

		await page.goto(`${WEB}/settings`);
		await page.locator(".settings-panel").first().waitFor();
		assert(await page.locator("main").count() === 1, "settings has one main landmark");

		await page.goto(`${WEB}/wiki`);
		await page.locator(".wiki-page, .wiki-main, .wiki-hub-page").first().waitFor();
		assert(await page.locator("main").count() === 1, "story wiki has one main landmark");

		const health = await page.request.get(`${WEB}/api/py/health`);
		assert(health.ok(), "the Next.js proxy reaches the API health check");

		assert(errors.length === 0, `no page or console errors (${errors.join(" | ")})`);
	} finally {
		await browser.close();
	}
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
