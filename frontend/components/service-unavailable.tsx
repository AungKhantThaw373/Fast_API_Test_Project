"use client";

import { useEffect, useState } from "react";

type ServiceUnavailableProps = {
	title?: string;
	description?: string;
	onRetry?: () => void;
	retrying?: boolean;
};

/**
 * Shown when an initial load fails because the API is unreachable or broken.
 * It deliberately replaces the empty authenticated shell: a signed-in header
 * with no data tells a customer nothing and looks like their work vanished.
 */
export function ServiceUnavailable({
	title = "Stillroom can't reach its server.",
	description = "The library couldn't be loaded because the connection to the server failed.",
	onRetry,
	retrying = false,
}: ServiceUnavailableProps) {
	const [online, setOnline] = useState(true);

	useEffect(() => {
		const sync = () => setOnline(navigator.onLine);
		sync();
		window.addEventListener("online", sync);
		window.addEventListener("offline", sync);
		return () => {
			window.removeEventListener("online", sync);
			window.removeEventListener("offline", sync);
		};
	}, []);

	return (
		<main className="status-page" id="main-content" tabIndex={-1}>
			<div className="status-shell">
				<span className="wordmark status-wordmark">
					<span className="wordmark-icon" aria-hidden="true">s</span>
					Stillroom
				</span>
				<section className="status-card" aria-labelledby="service-heading">
					<div className="eyebrow">{online ? "CONNECTION LOST" : "YOU'RE OFFLINE"}</div>
					<h1 id="service-heading">{title}</h1>
					<p>{description}</p>
					<p className="status-hint">
						Nothing is lost. Saved stories stay on the server, and any draft kept in this browser stays here.
					</p>
					<div className="status-actions">
						{onRetry && (
							<button className="button button-primary" onClick={onRetry} disabled={retrying}>
								{retrying ? "Trying again…" : "Try again"}
							</button>
						)}
					</div>
					<details className="status-details">
						<summary>What can I do?</summary>
						<p>Check that this device is online, then try again. If the message keeps appearing, the Stillroom service may be restarting or temporarily unavailable. Your text stays where it was.</p>
					</details>
				</section>
			</div>
		</main>
	);
}
