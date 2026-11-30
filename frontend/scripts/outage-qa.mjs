// Customer-facing outage QA. Run against `next start`, not `next dev`.
// The API stays up: every /api/py request is aborted in the browser so the
// outage path can be repeated without stopping the server. Requires the demo
// account; the chapter and wiki checks are skipped when the account has no story.
import { chromium } from "playwright";

const WEB = process.env.WEB_URL ?? "http://127.0.0.1:3000";
const EMAIL = "demo@stillroom.local";
const PASSWORD = "correct horse battery";

function assert(condition, message) {
	if (!condition) throw new Error(message);
	console.log(`PASS ${message}`);
}

function skip(message) {
	console.log(`SKIP ${message}`);
}

async function main() {
	const browser = await chromium.launch();
	const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
	const errors = [];
	page.on("pageerror", (error) => errors.push(String(error)));
	try {
		await page.goto(`${WEB}/login`);
		await page.getByLabel("Email").fill(EMAIL);
		await page.getByLabel("Password").fill(PASSWORD);
		await page.getByRole("button", { name: "Sign in" }).click();
		await page.waitForURL(/dashboard/, { timeout: 20_000 });
		await page.locator("#new-story-title").waitFor();

		const stories = await page.evaluate(async () => {
			const response = await fetch("/api/py/stories", { credentials: "include" });
			return response.json();
		});
		const story = (stories.stories ?? []).find((item) => (item.chapter_count ?? 0) >= 2) ?? stories.stories?.[0];

		await page.route("**/api/py/**", (route) => route.abort("failed"));
		await page.goto(`${WEB}/dashboard`);
		await page.getByRole("heading", { name: "Stillroom can't reach its server." }).waitFor({ timeout: 15_000 });
		assert(await page.locator("main").count() === 1, "the outage screen has one main landmark");
		assert(await page.getByRole("button", { name: "Try again" }).isVisible(), "the outage screen offers a retry");
		assert((await page.getByText("Request failed", { exact: false }).count()) === 0, "the outage screen hides raw request errors");

		await page.setViewportSize({ width: 375, height: 812 });
		const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
		assert(overflow <= 1, "the outage screen reflows without horizontal overflow at 375 px");
		await page.setViewportSize({ width: 1280, height: 900 });

		await page.unroute("**/api/py/**");
		await page.getByRole("button", { name: "Try again" }).click();
		await page.locator("#new-story-title").waitFor({ timeout: 15_000 });
		assert(await page.getByText("Pick up a thread.", { exact: false }).first().isVisible(), "retry restores the library when the connection returns");

		if (!story) {
			skip("the account has no story, so the chapter and wiki outage checks were skipped");
		} else {
			await page.goto(`${WEB}/stories/${story.id}`);
			const chapters = page.locator(".chapter-nav-item");
			await chapters.first().waitFor({ timeout: 15_000 });
			if (await chapters.count() >= 2) {
				await page.route("**/api/py/**", (route) => route.abort("failed"));
				await chapters.nth(1).click();
				const notice = page.getByText("Stillroom can't open that chapter because the server is unreachable.", { exact: false });
				await notice.waitFor({ timeout: 10_000 });
				assert(await notice.isVisible(), "a failed chapter switch explains the outage");
				assert(await page.locator(".chapter-title-input").isVisible(), "the current chapter stays open after a failed switch");
				assert((await page.getByText("Application error", { exact: false }).count()) === 0, "a failed chapter switch does not surface a Next.js error");
			} else {
				skip("the story has one chapter, so the chapter switch check was skipped");
			}

			await page.unroute("**/api/py/**");
			const entities = await page.evaluate(async (id) => (await fetch(`/api/py/stories/${id}/entities?limit=1`, { credentials: "include" })).json(), story.id);
			const arcs = await page.evaluate(async (id) => (await fetch(`/api/py/stories/${id}/arcs`, { credentials: "include" })).json(), story.id);

			await page.route("**/api/py/**", (route) => route.abort("failed"));
			await page.goto(`${WEB}/stories/${story.id}/wiki/review`);
			await page.getByRole("heading", { name: "The review inbox could not load." }).waitFor({ timeout: 15_000 });
			await page.getByRole("button", { name: "Try again" }).waitFor();
			assert(true, "the review inbox shows a retry state");

			await page.goto(`${WEB}/stories/${story.id}/wiki/threads`);
			await page.getByRole("heading", { name: "The thread board could not load." }).waitFor({ timeout: 15_000 });
			assert(true, "the thread board shows a retry state");

			const entity = entities.entities?.[0];
			if (entity) {
				await page.goto(`${WEB}/stories/${story.id}/wiki/${entity.id}`);
				await page.getByRole("heading", { name: "That entry could not load." }).waitFor({ timeout: 15_000 });
				assert(true, "the entity page shows a retry state");
			}

			const arc = arcs?.[0];
			if (arc) {
				await page.goto(`${WEB}/stories/${story.id}/wiki/arcs/${arc.id}`);
				await page.getByRole("heading", { name: "The arc could not load." }).waitFor({ timeout: 15_000 });
				assert(true, "the arc page shows a retry state");
			}
		}

		assert(errors.length === 0, `no uncaught page errors (${errors.join(" | ")})`);
	} finally {
		await browser.close();
	}
}

await main();
