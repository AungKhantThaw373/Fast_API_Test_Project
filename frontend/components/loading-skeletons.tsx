import { AppShell } from "@/components/app-shell";

function Bar({ className = "" }: { className?: string }) {
	return <span className={`skeleton-block ${className}`.trim()} />;
}

function Status({ children }: { children: React.ReactNode }) {
	return <p className="sr-only" role="status">{children}</p>;
}

/** The library keeps its shell while the shelf and hero fill in. */
export function LibrarySkeleton() {
	return (
		<AppShell active="library">
			<main className="library-content library-home page-skeleton" id="main-content" tabIndex={-1} aria-busy="true">
				<Status>Opening your library…</Status>
				<div aria-hidden="true">
					<div className="library-hero skeleton-hero">
						<div className="skeleton-stack">
							<Bar className="skeleton-kicker" />
							<Bar className="skeleton-display" />
							<Bar className="skeleton-display is-short" />
							<Bar className="skeleton-copy" />
							<Bar className="skeleton-copy is-short" />
							<div className="skeleton-create"><Bar className="skeleton-field" /><Bar className="skeleton-cta" /></div>
						</div>
						<div className="skeleton-stack">
							<div className="skeleton-stat-row"><Bar className="skeleton-stat" /><Bar className="skeleton-stat" /><Bar className="skeleton-stat" /></div>
							<Bar className="skeleton-feature" />
						</div>
					</div>
					<div className="skeleton-section-head">
						<div className="skeleton-stack"><Bar className="skeleton-kicker" /><Bar className="skeleton-heading" /></div>
						<Bar className="skeleton-count" />
					</div>
					<div className="story-grid">
						{[0, 1, 2].map((index) => (
							<div className="story-card skeleton-story" key={index}>
								<Bar className="skeleton-cover" />
								<div className="skeleton-story-copy">
									<Bar className="skeleton-meta" />
									<Bar className="skeleton-title-line" />
									<Bar className="skeleton-copy is-short" />
								</div>
							</div>
						))}
					</div>
				</div>
			</main>
		</AppShell>
	);
}

/** Settings keeps its two-column shape while profile and session data arrive. */
export function SettingsSkeleton() {
	return (
		<AppShell active="settings">
			<main className="settings-page page-skeleton" id="main-content" tabIndex={-1} aria-busy="true">
				<Status>Opening settings…</Status>
				<div aria-hidden="true">
					<div className="settings-head skeleton-head">
						<Bar className="skeleton-kicker" />
						<Bar className="skeleton-settings-title" />
						<Bar className="skeleton-copy" />
						<Bar className="skeleton-copy is-short" />
					</div>
					<div className="settings-layout">
						<div className="skeleton-settings-nav">
							{[0, 1, 2, 3].map((index) => (
								<div className="skeleton-nav-item" key={index}><Bar className="skeleton-index" /><div><Bar className="skeleton-nav-label" /><Bar className="skeleton-nav-hint" /></div></div>
							))}
						</div>
						<div className="skeleton-panel">
							<Bar className="skeleton-kicker" />
							<Bar className="skeleton-panel-title" />
							<Bar className="skeleton-copy" />
							<Bar className="skeleton-copy is-short" />
							<div className="skeleton-form-rows"><Bar className="skeleton-form-row" /><Bar className="skeleton-form-row" /><Bar className="skeleton-form-row" /></div>
							<Bar className="skeleton-cta" />
						</div>
					</div>
				</div>
			</main>
		</AppShell>
	);
}

/** The writing desk is a different shell, so it gets its own rail and page. */
export function StudioSkeleton() {
	return (
		<main className="studio-shell page-skeleton" id="main-content" tabIndex={-1} aria-busy="true">
			<Status>Opening your writing desk…</Status>
			<div className="chapter-rail skeleton-studio-rail" aria-hidden="true">
				<div className="skeleton-brand"><Bar className="skeleton-brand-mark" /><Bar className="skeleton-brand-name" /></div>
				<Bar className="skeleton-kicker" />
				<Bar className="skeleton-rail-title" />
				<div className="skeleton-chapter-list">
					{[0, 1, 2, 3, 4, 5].map((index) => <Bar className="skeleton-chapter" key={index} />)}
				</div>
			</div>
			<section className="writing-column">
				<div className="studio-topbar skeleton-topbar" aria-hidden="true"><Bar className="skeleton-breadcrumb" /><Bar className="skeleton-toolbar" /></div>
				<div className="editor-page skeleton-editor" aria-hidden="true">
					<Bar className="skeleton-editor-title" />
					<Bar className="skeleton-meta" />
					<div className="skeleton-prose">
						<Bar className="skeleton-copy" />
						<Bar className="skeleton-copy" />
						<Bar className="skeleton-copy is-short" />
						<Bar className="skeleton-copy" />
						<Bar className="skeleton-copy" />
						<Bar className="skeleton-copy is-short" />
						<Bar className="skeleton-copy" />
						<Bar className="skeleton-copy is-short" />
					</div>
				</div>
			</section>
		</main>
	);
}

/** The hub is already inside AppShell; only its shelf needs placeholder cards. */
export function WikiHubSkeleton() {
	return (
		<>
			<Status>Opening the shelves…</Status>
			<div className="wiki-hub-grid" aria-hidden="true">
				{[0, 1, 2, 3].map((index) => (
					<div className="wiki-hub-card skeleton-hub-card" key={index}>
						<div className="skeleton-hub-top"><Bar className="skeleton-count" /><Bar className="skeleton-count" /></div>
						<Bar className="skeleton-hub-title" />
						<Bar className="skeleton-copy is-short" />
						<Bar className="skeleton-hub-link" />
					</div>
				))}
			</div>
		</>
	);
}

/** Provider fields can take a moment on a cold API; keep the card outline. */
export function AISettingsSkeleton() {
	return (
		<div className="ai-provider-settings" aria-busy="true">
			<Status>Loading AI settings…</Status>
			<div className="ai-settings-card skeleton-ai-card" aria-hidden="true">
				{[0, 1, 2].map((index) => (
					<div className="skeleton-field-group" key={index}>
						<Bar className="skeleton-label" />
						<Bar className="skeleton-input" />
						<Bar className="skeleton-hint" />
					</div>
				))}
				<Bar className="skeleton-cta" />
			</div>
		</div>
	);
}
