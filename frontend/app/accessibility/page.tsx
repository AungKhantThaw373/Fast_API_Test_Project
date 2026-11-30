import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
	title: "Accessibility",
	description: "Stillroom's accessibility target, keyboard support, and known limitations.",
};

export default function AccessibilityPage() {
	return (
		<main className="legal-page" id="main-content" tabIndex={-1}>
			<Link className="legal-back" href="/login">← Back to sign in</Link>
			<header className="legal-head">
				<div className="eyebrow">ACCESSIBILITY / STATEMENT</div>
				<h1>A writing desk more people can reach.</h1>
				<p>Stillroom aims to meet WCAG 2.1 level AA for its core writing, library, settings, and wiki workflows. This statement describes what is built in, how it was checked, and where the limits are.</p>
			</header>

			<section>
				<h2>What is built in</h2>
				<ul>
					<li>Semantic landmarks, one page heading, and a “Skip to content” link that moves focus past the workspace rail.</li>
					<li>Full keyboard paths for navigation, dialogs, the command palette, the review inbox, chapter reordering, and wiki editing; visible focus rings throughout.</li>
					<li>Focus trapping and Escape handling in modal dialogs, with labels and descriptions tied to their controls.</li>
					<li>Live regions for search counts, save state, and async status, plus text labels alongside colour and status dots.</li>
					<li>Responsive layouts that reflow to a compact mobile header and bottom navigation without losing the writing desk or wiki controls.</li>
					<li>Reduced-motion support, a 12 px minimum interface text size, and light and dark themes with adjusted contrast.</li>
				</ul>
			</section>

			<section>
				<h2>Known limitations</h2>
				<ul>
					<li>The manuscript editor is a rich CodeMirror surface. Screen-reader support is usable, but complex selections, inline canon marks, and diff views are not yet equal to a plain text editor in every screen reader.</li>
					<li>Drag-and-drop has keyboard alternatives, but some pointer gestures still have no single-key equivalent.</li>
					<li>PDF export depends on the browser&apos;s print engine for page numbers and running headers.</li>
					<li>The interface has not been independently audited against every WCAG 2.1 AA success criterion, and no third-party accessibility overlay is installed.</li>
					<li>User-written content and AI-generated summaries can be structured poorly even when the application shell is accessible.</li>
				</ul>
			</section>

			<section>
				<h2>How it is checked</h2>
				<p>Accessibility is part of the automated browser suites and manual keyboard passes: focus order, dialog focus traps, keyboard-only inbox decisions, responsive reflow, contrast, and reduced motion. Automated checks catch regressions, not every barrier; a person using assistive technology should still try the workflows that matter to them.</p>
			</section>

			<section>
				<h2>Feedback and alternatives</h2>
				<p>If a page, dialog, or document blocks you, tell the operator of your Stillroom instance and include the page address, the assistive technology and browser you use, and what you expected to happen. If the interface cannot be used for a task, the operator can export your manuscript and wiki as Markdown, DOCX, EPUB, PDF, or a JSON backup so the work is not trapped in the app.</p>
			</section>

			<p className="legal-note">This statement covers the application interface, not a guarantee that every deployment is configured accessibly. See the <Link href="/privacy">privacy note</Link> for what data the app stores and when it leaves your machine.</p>
		</main>
	);
}
