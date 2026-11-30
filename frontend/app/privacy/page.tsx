import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
	title: "Privacy",
	description: "What Stillroom stores, when text leaves your machine, and how to export or delete it.",
};

export default function PrivacyPage() {
	return (
		<main className="legal-page" id="main-content" tabIndex={-1}>
			<Link className="legal-back" href="/login">← Back to sign in</Link>
			<header className="legal-head">
				<div className="eyebrow">PRIVACY / PLAIN LANGUAGE</div>
				<h1>Your pages, and where they live.</h1>
				<p>Stillroom is local-first writing software. This page describes what the application stores, what stays on your machine, and what can leave it. It describes the software, not a promise made by whoever hosts your copy.</p>
			</header>

			<section>
				<h2>What Stillroom stores</h2>
				<ul>
					<li>Your account name, email address, and a one-way password hash.</li>
					<li>Stories, chapters, revisions, wiki entries, facts, relationships, arcs, threads, and AI usage records.</li>
					<li>Session records, password-reset tokens, login attempts, and a short audit trail of sensitive account actions.</li>
					<li>Unsaved editor drafts in your browser&apos;s IndexedDB, plus theme and saved-view preferences in localStorage.</li>
				</ul>
				<p>This data lives in the PostgreSQL database the operator configures. The application does not send it to a Stillroom analytics service, advertising network, or telemetry endpoint.</p>
			</section>

			<section>
				<h2>Cookies and browser storage</h2>
				<p>Stillroom uses only what it needs to keep you signed in and to protect writes:</p>
				<ul>
					<li>An HttpOnly session cookie. It is marked <code>__Host-</code> and Secure when the deployment uses HTTPS.</li>
					<li>A readable CSRF cookie paired with a request header, which stops another site from submitting actions as you.</li>
					<li>Local storage for your theme and saved wiki views, and IndexedDB for crash recovery of unsaved editor text.</li>
				</ul>
				<p>There are no advertising, analytics, or cross-site tracking cookies, so there is nothing optional to consent to. If an operator adds analytics later, they must update this page and provide consent where the law requires it.</p>
			</section>

			<section>
				<h2>When text leaves the machine</h2>
				<p>Local Ollama is the default AI path. If you choose a cloud provider, or the operator configures one, the text needed for that action can be sent to that provider: search queries and retrieved passages, chapter text for extraction, summaries and entity details for continuity and recaps, and the model settings. The provider&apos;s retention and training terms apply to that copy, not Stillroom&apos;s.</p>
				<p>You can keep a story local, disable external analysis, or use a local provider. Your provider choice is visible in AI settings and the usage ledger.</p>
			</section>

			<section>
				<h2>Retention, export, and deletion</h2>
				<ul>
					<li>Trashed stories and chapters are kept for 30 days, then purged.</li>
					<li>Finished background jobs are eligible for cleanup after 30 days; an operator runs that cleanup.</li>
					<li>You can export every account-owned story, chapter, wiki record, preference, and non-secret setting from Settings → Data &amp; privacy.</li>
					<li>Account deletion requires your username and password. It removes your account and active data immediately; older backups and provider-side copies age out on their own schedules.</li>
				</ul>
				<p>Backups are created by the operator. They are not encrypted by the backup script by default; store them on an encrypted disk and protect the encryption keys separately.</p>
			</section>

			<section>
				<h2>What the software cannot promise</h2>
				<p>Stillroom is not a hardened multi-tenant service. It has ownership checks, CSRF protection, rate limits, revocable sessions, and security headers, but it does not encrypt each story with its own key, separate administrator duties, or protect against a compromised host, browser extension, or database superuser. Use disk encryption, restrict network access, keep the database private, and read the operator&apos;s deployment notes before trusting a shared instance with unpublished work.</p>
			</section>

			<p className="legal-note">This is a plain-language summary of how the application behaves. It is not legal advice, and a hosted deployment may have additional terms from its operator. See the <Link href="/accessibility">accessibility statement</Link> for how the interface is designed to work with assistive technology.</p>
		</main>
	);
}
