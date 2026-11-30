"use client";

import Link from "next/link";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
	return (
		<main className="status-page" id="main-content" tabIndex={-1}>
			<section className="status-card" aria-labelledby="error-heading">
				<div className="eyebrow">500 / INTERRUPTED</div>
				<h1 id="error-heading">Something interrupted this page.</h1>
				<p>The page did not finish loading. Trying again is safe; nothing you have already saved is lost.</p>
				<div className="status-actions">
					<button className="button button-primary" onClick={() => reset()}>Try again</button>
					<Link className="text-button" href="/dashboard">Back to the library</Link>
				</div>
				{error.digest && <p className="status-reference">Reference: {error.digest}</p>}
			</section>
		</main>
	);
}
