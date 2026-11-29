"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AppShell } from "@/components/app-shell";
import { AddEntityDialog } from "@/components/wiki/add-entity-dialog";
import { StoryMobileNav } from "@/components/story-mobile-nav";
import { CommandPalette } from "@/components/command-palette";
import { SavedViews } from "@/components/wiki/saved-views";
import { WikiFormatDialog } from "@/components/wiki/wiki-format-dialog";
import { WikiFormatProvider } from "@/components/wiki/wiki-format-context";
import { useArcs, useCanonCoverage, useChapters, useEntities, useStory, useWikiFormat } from "@/components/wiki/use-wiki";
import { api, type WikiFormat } from "@/lib/api";
import {
	ENTITY_TYPES,
	EMPTY_FILTERS,
	activeFilterLabels,
	entityTypeLabel,
	filtersForApi,
	hasActiveFilters,
	parseFilters,
	toSearchParams,
	type WikiFilters,
} from "@/components/wiki/wiki-filters";

function WikiShellInner({ storyId, children }: { storyId: string; children: React.ReactNode }) {
	const router = useRouter();
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const filters = useMemo(() => parseFilters(new URLSearchParams(searchParams.toString())), [searchParams]);
	const searchRef = useRef<HTMLInputElement>(null);
	const [addOpen, setAddOpen] = useState(false);
	const [formatOpen, setFormatOpen] = useState(false);
	const [filtersOpen, setFiltersOpen] = useState(false);
	const [user, setUser] = useState<string | null>(null);
	const [newDismissed, setNewDismissed] = useState(false);
	// ?new=1 is the deep link the command palette uses; closing clears it.
	const newParam = searchParams.get("new");
	const newFromUrl = Boolean(newParam) && !newDismissed;
	const dialogOpen = addOpen || newFromUrl;
	const closeDialog = () => {
		setAddOpen(false);
		if (newFromUrl) {
			setNewDismissed(true);
			router.replace(`${pathname}${toSearchParams(filters)}`, { scroll: false });
		}
	};

	const apply = useCallback(
		(next: WikiFilters) => {
			const query = toSearchParams(next);
			router.replace(`${pathname}${query}`, { scroll: false });
		},
		[pathname, router],
	);

	const story = useStory(storyId);
	const wikiFormat = useWikiFormat(storyId);
	const arcs = useArcs(storyId);
	const chapters = useChapters(storyId);
	const coverage = useCanonCoverage(storyId);
	const entities = useEntities(storyId, filtersForApi(filters));
	const rows = useMemo(() => entities.data ?? [], [entities.data]);
	const configuredTypes = useMemo(
		() => wikiFormat.data?.types.map((item) => item.key) ?? ENTITY_TYPES,
		[wikiFormat.data],
	);
	const typeOptions = useMemo(() => {
		const seen = new Set<string>(configuredTypes);
		for (const row of rows) seen.add(row.entity_type);
		if (filters.type) seen.add(filters.type);
		return [...seen].sort((a, b) => {
			const configuredA = configuredTypes.indexOf(a);
			const configuredB = configuredTypes.indexOf(b);
			if (configuredA !== -1 && configuredB !== -1) return configuredA - configuredB;
			if (configuredA !== -1) return -1;
			if (configuredB !== -1) return 1;
			return entityTypeLabel(a, wikiFormat.data).localeCompare(entityTypeLabel(b, wikiFormat.data));
		});
	}, [configuredTypes, filters.type, rows, wikiFormat.data]);
	const railFilterCount = Number(Boolean(filters.type)) + Number(Boolean(filters.status)) + Number(Boolean(filters.arc));
	const currentArc = coverage.data?.arcs.find((arc) => arc.arc_id === coverage.data?.current_arc_id);
	const currentArcIndex = currentArc ? (coverage.data?.arcs.indexOf(currentArc) ?? -1) + 1 : 0;

	useEffect(() => {
		let active = true;
		api.me().then((me) => { if (active) setUser(me.username); }).catch(() => undefined);
		return () => { active = false; };
	}, []);

	// `/` focuses search from anywhere on the page.
	useEffect(() => {
		function onKeyDown(event: KeyboardEvent) {
			const target = event.target as HTMLElement | null;
			const typing = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
			if (event.key === "/" && !typing) {
				event.preventDefault();
				searchRef.current?.focus();
			}
			if (event.key === "Escape" && typing && target === searchRef.current) {
				apply({ ...filters, q: "" });
			}
		}
		document.addEventListener("keydown", onKeyDown);
		return () => document.removeEventListener("keydown", onKeyDown);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [filters]);

	const clearAll = () => {
		apply(EMPTY_FILTERS);
		searchRef.current?.focus();
	};

	const isIndex = pathname.endsWith("/wiki");

	const storyRail = (
		<div className="story-rail">
			<Link className="story-rail-back" href={`/stories/${storyId}`}>← Writing desk</Link>
			<div className="story-rail-kicker">STORY WIKI</div>
			<div className="story-rail-title-row">
				<div className="story-rail-title" title={story.data?.title ?? ""}>{story.data?.title ?? "Loading story…"}</div>
				<button type="button" className="story-rail-format" onClick={() => setFormatOpen(true)} disabled={!wikiFormat.data} title="Choose entry types, sections, and fields">Format</button>
			</div>

			{coverage.data && coverage.data.chapters > 0 ? (
				currentArc ? (
					<Link className="story-rail-coverage" href={`/stories/${storyId}/wiki/arcs/${currentArc.arc_id}`} aria-label={`Canon coverage: arc ${currentArcIndex} of ${coverage.data.arcs.length}, ${currentArc.extracted_count} of ${currentArc.chapter_count} chapters extracted`}>
						<span>Canon coverage</span>
						<strong>Arc {currentArcIndex} of {coverage.data.arcs.length}</strong>
						<small>{currentArc.extracted_count.toLocaleString()} of {currentArc.chapter_count.toLocaleString()} chapters extracted</small>
					</Link>
				) : (
					<div className="story-rail-coverage">
						<span>Canon coverage</span>
						<strong>{coverage.data.extracted.toLocaleString()} of {coverage.data.chapters.toLocaleString()}</strong>
						<small>Assign chapters to an arc to track it here.</small>
					</div>
				)
			) : null}

			<nav className="story-wiki-nav" aria-label="Wiki sections">
				<Link href={`/stories/${storyId}/wiki`} aria-current={isIndex ? "page" : undefined}>Wiki</Link>
				<Link href={`/stories/${storyId}/wiki/review`} aria-current={pathname.endsWith("/review") ? "page" : undefined}>Review</Link>
				<Link href={`/stories/${storyId}/wiki/threads`} aria-current={pathname.endsWith("/threads") ? "page" : undefined}>Threads</Link>
				<Link href={`/stories/${storyId}`}>Write</Link>
			</nav>
		</div>
	);

	const storyTools = (
		<div className="wiki-tools">
			<div className="wiki-tools-head">
				<span>FIND AN ENTRY</span>
				<strong>Search the wiki</strong>
			</div>
			<label className="wiki-search">
				<span className="sr-only">Search the wiki</span>
				<input ref={searchRef} type="search" value={filters.q} onChange={(event) => apply({ ...filters, q: event.target.value })} placeholder="Names, aliases…  /" autoComplete="off" />
			</label>
			<div className="wiki-tools-filters">
				<label className="wiki-select">
					<span>Type</span>
					<select value={filters.type} onChange={(event) => apply({ ...filters, type: event.target.value })}>
						<option value="">Every type</option>
						{typeOptions.map((type) => <option key={type} value={type}>{entityTypeLabel(type, wikiFormat.data)}</option>)}
					</select>
				</label>
				<label className="wiki-select">
					<span>Status</span>
					<select value={filters.status} onChange={(event) => apply({ ...filters, status: event.target.value })}>
						<option value="">Any status</option>
						<option value="active">Active</option>
						<option value="archived">Archived</option>
					</select>
				</label>
			</div>
			<label className="wiki-select">
				<span>Arc</span>
				<select value={filters.arc} onChange={(event) => apply({ ...filters, arc: event.target.value })} aria-label="Filter by arc">
					<option value="">Every arc</option>
					{(arcs.data ?? []).map((arc) => <option key={arc.id} value={arc.id}>{arc.name}</option>)}
				</select>
			</label>
			<div className="wiki-result-count" role="status" aria-live="polite">
				{entities.isPending ? "Counting…" : `${rows.length} ${rows.length === 1 ? "entry" : "entries"}`}
				{hasActiveFilters(filters) && <button className="text-button subtle" onClick={clearAll}>Clear</button>}
			</div>
			<SavedViews filters={filters} onApply={apply} types={wikiFormat.data?.types} />
			<button className="button button-primary button-wide wiki-new-button" onClick={() => setAddOpen(true)}>＋ New entry</button>
			<p className="story-rail-keys"><kbd>j</kbd>/<kbd>k</kbd> move · <kbd>Enter</kbd> open · <kbd>/</kbd> search</p>
		</div>
	);

	const mobileStoryControls = (
		<div className="wiki-mobile-controls wiki-filters" data-filters-open={filtersOpen ? "true" : "false"}>
			<div className="wiki-mobile-head">
				<Link className="wiki-mobile-back" href={`/stories/${storyId}`}>← Desk</Link>
				<div className="wiki-mobile-title"><span>STORY WIKI</span><strong>{story.data?.title ?? "Wiki"}</strong></div>
				<button type="button" className="wiki-format-button" onClick={() => setFormatOpen(true)} disabled={!wikiFormat.data}>Format</button>
			</div>
			<label className="wiki-search">
				<span className="sr-only">Search the wiki</span>
				<input type="search" value={filters.q} onChange={(event) => apply({ ...filters, q: event.target.value })} placeholder="Search names, aliases…" autoComplete="off" />
			</label>
			<button type="button" className="wiki-filter-toggle" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((value) => !value)}>
				{filtersOpen ? "Hide filters" : "Filters"}{railFilterCount ? ` · ${railFilterCount}` : ""}
			</button>
			<div className="wiki-mobile-filter-body">
				<label className="wiki-select">
					<span>Type</span>
					<select value={filters.type} onChange={(event) => apply({ ...filters, type: event.target.value })}>
						<option value="">Every type</option>
						{typeOptions.map((type) => <option key={type} value={type}>{entityTypeLabel(type, wikiFormat.data)}</option>)}
					</select>
				</label>
				<label className="wiki-select">
					<span>Status</span>
					<select value={filters.status} onChange={(event) => apply({ ...filters, status: event.target.value })}>
						<option value="">Any status</option>
						<option value="active">Active</option>
						<option value="archived">Archived</option>
					</select>
				</label>
				<label className="wiki-select">
					<span>Arc</span>
					<select value={filters.arc} onChange={(event) => apply({ ...filters, arc: event.target.value })}>
						<option value="">Every arc</option>
						{(arcs.data ?? []).map((arc) => <option key={arc.id} value={arc.id}>{arc.name}</option>)}
					</select>
				</label>
				<div className="wiki-result-count" role="status" aria-live="polite">
					{entities.isPending ? "Counting…" : `${rows.length} ${rows.length === 1 ? "entry" : "entries"}`}
					{hasActiveFilters(filters) && <button className="text-button subtle" onClick={clearAll}>Clear</button>}
				</div>
			</div>
			<button className="button button-primary button-wide wiki-new-button" onClick={() => setAddOpen(true)}>＋ New entry</button>
		</div>
	);

	return (
		<AppShell active="wiki" user={user} showBottomNav={false} rail={storyRail} aside={isIndex ? storyTools : undefined} lockPage>
			{mobileStoryControls}
			<WikiFormatProvider format={wikiFormat.data ?? null}>
				<main className="wiki-main" id="main-content" tabIndex={-1}>{children}</main>
			</WikiFormatProvider>

			<CommandPalette storyId={storyId} chapters={chapters.data ?? []} />

			{dialogOpen && (
				<AddEntityDialog
					storyId={storyId}
					format={wikiFormat.data}
					initial={{ entityType: configuredTypes[0] ?? "character" }}
					onClose={closeDialog}
					onCreated={(entity) => {
						closeDialog();
						router.push(`/stories/${storyId}/wiki/${entity.id}`);
					}}
				/>
			)}
			{formatOpen && wikiFormat.data && (
				<WikiFormatDialog storyId={storyId} format={wikiFormat.data} onClose={() => setFormatOpen(false)} />
			)}
			<StoryMobileNav storyId={storyId} />
		</AppShell>
	);
}
export function WikiShell({ storyId, children }: { storyId: string; children: React.ReactNode }) {
	return (
		<Suspense fallback={<div className="wiki-loading">Opening the wiki…</div>}>
			<WikiShellInner storyId={storyId}>{children}</WikiShellInner>
		</Suspense>
	);
}

export function activeFilterSummary(filters: WikiFilters, format?: WikiFormat | null): string {
	return activeFilterLabels(filters, format).join(" · ");
}
