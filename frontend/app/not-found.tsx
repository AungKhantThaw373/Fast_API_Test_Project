import Link from "next/link";

export default function NotFound() {
	return (
		<main className="status-page" id="main-content" tabIndex={-1}>
			<section className="status-card" aria-labelledby="not-found-heading">
				<div className="eyebrow">404 / OFF THE MAP</div>
				<h1 id="not-found-heading">This page is not in the story.</h1>
				<p>The address may have changed, or the page may have been moved or removed. Your work is still where you left it.</p>
				<div className="status-actions">
					<Link className="button button-primary" href="/dashboard">Back to the library</Link>
					<Link className="text-button" href="/">Return home</Link>
				</div>
			</section>
		</main>
	);
}
