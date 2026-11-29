"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
	return (
		<html lang="en">
			<body style={{ margin: 0, background: "#f4f5f7", color: "#1f2937", fontFamily: "Arial, Helvetica, sans-serif" }}>
				<main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: "32px 20px" }}>
					<section style={{ width: "min(100%, 520px)", padding: "36px", border: "1px solid #e2e6ec", borderRadius: "10px", background: "#ffffff" }}>
						<p style={{ margin: 0, color: "#667085", fontSize: "12px", fontWeight: 700, letterSpacing: "1.4px" }}>STILLROOM / STARTUP ERROR</p>
						<h1 style={{ margin: "12px 0 10px", fontFamily: "Georgia, serif", fontSize: "36px", fontWeight: 400, letterSpacing: "-1px" }}>Stillroom could not start this page.</h1>
						<p style={{ margin: "0 0 24px", color: "#667085", lineHeight: 1.6 }}>Your saved work is still in the database. Reload once; if the page stays empty, check that the API and database are running.</p>
						<button type="button" onClick={() => reset()} style={{ minHeight: "40px", padding: "0 16px", border: 0, borderRadius: "6px", background: "#2563eb", color: "#ffffff", cursor: "pointer" }}>Try again</button>
					</section>
				</main>
			</body>
		</html>
	);
}
