'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from 'react';
import { toast } from 'sonner';
import { CaptureDialog, type CaptureMode, type CaptureSelection } from '@/components/wiki/capture-dialog';
import { NameCandidatesPanel } from '@/components/wiki/name-candidates-panel';
import { ChapterRail } from '@/components/studio/chapter-rail';
import { ChapterHistoryDialog } from '@/components/studio/chapter-history-dialog';
import { EditorFormatBar } from '@/components/studio/editor-format-bar';
import { StoryWikiPeek } from '@/components/studio/story-wiki-peek';
import { ThemeToggle } from '@/components/theme-toggle';
import { CommandPalette } from '@/components/command-palette';
import { EditorPreferencesMenu } from '@/components/editor-preferences';
import { ExportPanel } from '@/components/export-panel';
import { StudioSkeleton } from '@/components/loading-skeletons';
import { ServiceUnavailable } from '@/components/service-unavailable';
import { StylePanel } from '@/components/style-panel';
import { RecapPanel } from '@/components/recap-panel';
import ManuscriptEditor, { type ManuscriptEditorHandle, type ManuscriptFormat } from '@/components/manuscript-editor';
import { StorySearch } from '@/components/story-search';
import { ConflictDialog } from '@/components/conflict-dialog';
import { ConfirmProvider, useConfirm } from '@/components/confirm-dialog';
import { ApiRequestError, api, isServiceUnavailable, type BibleEntry, type Chapter, type ChapterRevisionSummary, type ContinuityFinding, type RevisionDiff, type AIUsage, type Story, type StoryDetails, type StoryArc, type WikiEntity } from '@/lib/api';
import { isUnauthorized } from '@/lib/auth-redirect';
import { decideDraft, deleteDraft, getDraft, type DraftRecord } from '@/lib/draft-buffer';
import { saveStatus } from '@/lib/save-state';
import { getEditorPreferencesSnapshot, getServerEditorPreferencesSnapshot, subscribeEditorPreferences, updateEditorPreferences } from '@/lib/editor-preferences';
import { useChapterSaves, type ConflictPrompt } from '@/components/studio/use-chapter-saves';
import { lineText } from '@/lib/selection';
import { analyzeStyle, type StyleIssue } from '@/lib/style-analysis';

type Pane = 'notes' | 'wiki' | 'threads' | 'findings' | 'mentions' | 'find' | 'style' | 'recap';
const REVIEW_PANES: ReadonlySet<Pane> = new Set(['findings', 'mentions', 'style', 'recap']);

function wordCount(text: string) {
	const prose = text.replace(/\*\*|~~|==|<[^>]+>|\*/g, '');
	return prose.trim() ? prose.trim().split(/\s+/).length : 0;
}

export default function StoryStudio({ storyId }: { storyId: string }) {
	return (
		<ConfirmProvider>
			<StoryStudioInner storyId={storyId} />
		</ConfirmProvider>
	);
}

function StoryStudioInner({ storyId }: { storyId: string }) {
	const confirm = useConfirm();
	const router = useRouter();
	const searchParams = useSearchParams();
	// Deep links from the wiki: ?chapter=<id>&line=<n> opens that passage.
	const deepChapterId = searchParams.get('chapter');
	const deepLine = Number(searchParams.get('line') ?? '') || 0;
	const jumpedRef = useRef('');
	const editorRef = useRef<ManuscriptEditorHandle>(null);
	const [pendingFormat, setPendingFormat] = useState<ManuscriptFormat | null>(null);
	const scanBusyRef = useRef(false);
	const lastScannedWordsRef = useRef(new Map<string, number>());
	const draftEditVersionRef = useRef(0);
	const [recovered, setRecovered] = useState(false);
	const [capture, setCapture] = useState<CaptureSelection | null>(null);
	const editorPreferences = useSyncExternalStore(subscribeEditorPreferences, getEditorPreferencesSnapshot, getServerEditorPreferencesSnapshot);
	const [selection, setSelection] = useState<{ text: string; line: number } | null>(null);
	const [historyDiff, setHistoryDiff] = useState<RevisionDiff | null>(null);

	const [story, setStory] = useState<StoryDetails | null>(null);
	const [chapters, setChapters] = useState<Chapter[]>([]);
	const [otherStories, setOtherStories] = useState<Story[]>([]);
	const [activeId, setActiveId] = useState('');
	const [draftTitle, setDraftTitle] = useState('');
	const [draftContent, setDraftContent] = useState('');
	const [entries, setEntries] = useState<BibleEntry[]>([]);
	const [wikiEntities, setWikiEntities] = useState<WikiEntity[]>([]);
	const [findings, setFindings] = useState<ContinuityFinding[]>([]);
	const [findingsChapterId, setFindingsChapterId] = useState('');
	const [findingsTargetChapterId, setFindingsTargetChapterId] = useState('');
	const [aiUsage, setAIUsage] = useState<AIUsage | null>(null);
	const [bibleScanStart, setBibleScanStart] = useState(1);
	const [bibleScanEnd, setBibleScanEnd] = useState(1);
	const [bibleScanForce, setBibleScanForce] = useState(false);
	const [bibleScanPending, setBibleScanPending] = useState<Array<{ id: string; revision: number }>>([]);
	const [scanningBible, setScanningBible] = useState(false);
	const [bibleScanMessage, setBibleScanMessage] = useState('');
	const [bibleScanFailed, setBibleScanFailed] = useState(false);
	const [historyOpen, setHistoryOpen] = useState(false);
	const [chapterHistory, setChapterHistory] = useState<ChapterRevisionSummary[]>([]);
	const [historyLoading, setHistoryLoading] = useState(false);
	const [findingFilter, setFindingFilter] = useState<'open' | 'resolved' | 'dismissed' | 'all'>('open');
	const [pane, setPane] = useState<Pane>('notes');
	const [askFocus, setAskFocus] = useState(0);
	const [loading, setLoading] = useState(true);
	const [loadFailure, setLoadFailure] = useState<{ message: string; unavailable: boolean } | null>(null);
	const [reloadKey, setReloadKey] = useState(0);
	const [checking, setChecking] = useState(false);
	const [indexWorkerAlive, setIndexWorkerAlive] = useState<boolean | null>(null);
	const [checkRetryCountdown, setCheckRetryCountdown] = useState(0);
	const [scanProgress, setScanProgress] = useState<{ scenes_done?: number; scenes_total?: number; scenes_failed?: number } | null>(null);
	const [lastScan, setLastScan] = useState<{ chapterId: string; revision: number } | null>(null);
	const [focusMode, setFocusMode] = useState(false);
	const [paneOpen, setPaneOpen] = useState(true);
	const [mobileDeskOpen, setMobileDeskOpen] = useState(false);
	const [deskEntityId, setDeskEntityId] = useState<string | null>(null);
	const [deskFocusKey, setDeskFocusKey] = useState(0);
	const storyMenuRef = useRef<HTMLDetailsElement>(null);
	const closeStoryMenu = () => {
		if (storyMenuRef.current) storyMenuRef.current.open = false;
	};
	const openDeskPane = (next: Pane) => {
		setPane(next);
		setPaneOpen(true);
		setMobileDeskOpen(true);
		setFocusMode(false);
	};
	const closeDesk = () => {
		setPaneOpen(false);
		setMobileDeskOpen(false);
	};
	const toggleDesk = () => {
		if (focusMode) {
			setFocusMode(false);
			setPaneOpen(true);
			setMobileDeskOpen(true);
			return;
		}
		if (paneOpen) closeDesk();
		else openDeskPane(pane);
	};
	const [arcs, setArcs] = useState<StoryArc[]>([]);
	const [paneWidth, setPaneWidth] = useState(() => {
		if (typeof window === 'undefined') return 372;
		const stored = Number(window.localStorage.getItem('stillroom:pane-width'));
		return Number.isFinite(stored) && stored > 0 ? Math.min(Math.max(stored, 320), 720) : 372;
	});
	const [error, setError] = useState('');
	const [notice, setNotice] = useState('');
	const [exportOpen, setExportOpen] = useState(false);
	useEffect(() => {
		const closeOnOutside = (event: PointerEvent) => {
			const menu = storyMenuRef.current;
			if (!exportOpen && menu?.open && !menu.contains(event.target as Node)) menu.open = false;
		};
		document.addEventListener('pointerdown', closeOnOutside);
		return () => document.removeEventListener('pointerdown', closeOnOutside);
	}, [exportOpen]);
	const {
		saveState,
		setSaveState,
		conflict,
		setConflict,
		hasUnsavedChanges,
		setHasUnsavedChanges,
		revisionRef,
		savedRef,
		saveIdRef,
		draftRef,
		persistChapter,
		flushSaves,
	} = useChapterSaves({
		storyId,
		activeId,
		draftTitle,
		draftContent,
		setChapters,
		setEntries,
		setError,
	});

	const activeChapter = chapters.find((chapter) => chapter.id === activeId) ?? null;
	const activeChapterId = activeChapter?.id;
	const activeChapterRevision = activeChapter?.revision;
	const words = wordCount(draftContent);
	const earlierChapters = chapters.filter((chapter) => chapter.chapter_number < (activeChapter?.chapter_number ?? 0));
	const earlierIndexedCount = earlierChapters.filter((chapter) => chapter.index_status === 'indexed').length;
	const earlierChaptersReady = earlierChapters.length > 0 && earlierIndexedCount === earlierChapters.length;
	const memoryIndexing = activeChapter !== null && (activeChapter.index_status === 'pending' || activeChapter.index_status === 'indexing');
	const indexWorkerOffline = memoryIndexing && indexWorkerAlive === false;
	const currentFindings = useMemo(() => findingsChapterId === findingsTargetChapterId ? findings : [], [findings, findingsChapterId, findingsTargetChapterId]);
	const visibleFindings = useMemo(() => currentFindings.filter((finding) => findingFilter === 'all' || finding.review_status === findingFilter), [currentFindings, findingFilter]);
	const deferredDraftContent = useDeferredValue(draftContent);
	const [dismissedStyleIds, setDismissedStyleIds] = useState<Set<string>>(() => new Set());
	const [dismissedStylePatterns, setDismissedStylePatterns] = useState<Set<string>>(() => new Set());
	const styleReport = useMemo(
		() => (pane === 'style' && paneOpen ? analyzeStyle(deferredDraftContent, activeId || 'chapter') : null),
		[activeId, deferredDraftContent, pane, paneOpen],
	);
	const styleIssues = useMemo(
		() => (styleReport?.issues ?? []).filter((issue) => !dismissedStyleIds.has(issue.id) && !dismissedStylePatterns.has(issue.patternId)),
		[dismissedStyleIds, dismissedStylePatterns, styleReport],
	);
	const dismissedStyleCount = dismissedStyleIds.size + dismissedStylePatterns.size;

	/** Merge the server chapter with any local write-ahead copy. */
	const resolveChapterDraft = useCallback(async (fullChapter: Chapter) => {
		const server = {
			revision: fullChapter.revision,
			title: fullChapter.title,
			content: fullChapter.content ?? '',
		};
		let buffer: DraftRecord | undefined;
		try {
			buffer = await getDraft(fullChapter.id);
		} catch {
			buffer = undefined;
		}
		const decision = decideDraft(server, buffer);
		if (decision.action === 'server') {
			if (buffer) await deleteDraft(fullChapter.id).catch(() => undefined);
			return { title: server.title, content: server.content, recovered: false, conflict: null };
		}
		if (decision.action === 'use-local') {
			return { title: buffer!.title, content: buffer!.content, recovered: true, conflict: null };
		}
		// A revision mismatch is never resolved silently: show the local text and
		// let the writer choose between it and the saved version.
		return {
			title: buffer!.title,
			content: buffer!.content,
			recovered: false,
			conflict: {
				localTitle: buffer!.title,
				localContent: buffer!.content,
				serverTitle: server.title,
				serverContent: server.content,
				serverRevision: server.revision,
			} satisfies ConflictPrompt,
		};
	}, []);

	const refreshBible = useCallback(async () => {
		try {
			const [bible, entities] = await Promise.all([api.bible(storyId), api.entities(storyId).catch(() => null)]);
			setEntries(bible);
			if (entities) setWikiEntities(entities);
		} catch { /* Keep the draft available during brief reconnects. */ }
	}, [storyId]);

	useEffect(() => {
		let alive = true;
		async function load() {
			setLoading(true);
			setLoadFailure(null);
			try {
				const [storyData, bible, entityList, storyList, arcList, usage] = await Promise.all([
					api.story(storyId),
					api.bible(storyId),
					api.entities(storyId).catch(() => [] as WikiEntity[]),
					api.stories(),
					// Arcs are optional furniture: an empty list must never block the draft.
					api.arcs(storyId).catch(() => [] as StoryArc[]),
					api.aiUsage(storyId).catch(() => null),
				]);
				if (!alive) return;
				setStory(storyData);
				setAIUsage(usage);
				setChapters(storyData.chapters);
				setArcs(arcList);
				setEntries(bible);
				setWikiEntities(entityList);
				setOtherStories(storyList.filter((item) => item.id !== storyId));
				setBibleScanStart(1);
				setBibleScanEnd(storyData.chapters.at(-1)?.chapter_number ?? 1);
				const rememberedId = window.sessionStorage.getItem(`stillroom-active-chapter:${storyId}`);
				const initialChapter =
					storyData.chapters.find((chapter) => chapter.id === deepChapterId)
					?? storyData.chapters.find((chapter) => chapter.id === rememberedId)
					?? storyData.chapters[0];
				if (initialChapter) {
					const fullChapter = await api.chapter(initialChapter.id);
					if (!alive) return;
					const resolved = await resolveChapterDraft(fullChapter);
					if (!alive) return;
					setActiveId(initialChapter.id);
					setFindingsTargetChapterId(initialChapter.id);
					setHasUnsavedChanges(resolved.conflict !== null);
					setRecovered(resolved.recovered);
					setConflict(resolved.conflict);
					revisionRef.current.set(fullChapter.id, fullChapter.revision);
					setSaveState(resolved.conflict
						? { status: 'conflict', serverRevision: fullChapter.revision, localContent: resolved.content }
						: { status: 'saved', revision: fullChapter.revision });
					setDraftTitle(resolved.title);
					setDraftContent(resolved.content);
					setChapters((current) => current.map((chapter) => chapter.id === fullChapter.id ? fullChapter : chapter));
					for (const chapter of storyData.chapters) revisionRef.current.set(chapter.id, chapter.revision);
					savedRef.current.set(initialChapter.id, { title: fullChapter.title, content: fullChapter.content ?? '' });
					window.sessionStorage.setItem(`stillroom-active-chapter:${storyId}`, initialChapter.id);
				}
			} catch (cause) {
				if (!alive) return;
				if (isUnauthorized(cause)) return;
				setLoadFailure({
					message: cause instanceof Error ? cause.message : 'This story could not be opened.',
					unavailable: isServiceUnavailable(cause),
				});
			} finally {
				if (alive) setLoading(false);
			}
		}
		void load();
		return () => { alive = false; };
	}, [storyId, router, resolveChapterDraft, deepChapterId, revisionRef, savedRef, setConflict, setHasUnsavedChanges, setSaveState, reloadKey]);

	// Once the linked chapter is on screen, put the caret on the cited line.
	useEffect(() => {
		if (!deepLine || !activeId || !editorRef.current) return;
		const marker = `${activeId}:${deepLine}`;
		if (jumpedRef.current === marker) return;
		if (!lineText(draftContent, deepLine)) return;
		jumpedRef.current = marker;
		editorRef.current.focusLine(deepLine);
	}, [activeId, deepLine, draftContent]);

	useEffect(() => {
		if (checkRetryCountdown <= 0) return;
		const timer = window.setTimeout(() => setCheckRetryCountdown((remaining) => Math.max(0, remaining - 1)), 1000);
		return () => window.clearTimeout(timer);
	}, [checkRetryCountdown]);

	useEffect(() => {
		if (!activeChapterId) return;
		const chapterId = activeChapterId;
		const key = `stillroom-scan:${storyId}:${chapterId}`;
		const jobId = window.sessionStorage.getItem(key);
		if (!jobId) return;
		const activeJobId = jobId;
		let alive = true;
		async function resume() {
			setChecking(true);
			setNotice('Resuming the continuity check that was running before the page reloaded.');
			try {
				let completed = false;
				for (let attempt = 0; attempt < 600; attempt += 1) {
					await new Promise<void>((resolve) => window.setTimeout(resolve, 1000));
					if (!alive) return;
					const job = await api.job(activeJobId);
					setScanProgress(job.progress);
					if (job.status === 'succeeded') { completed = true; break; }
					if (job.status === 'cancelled' || job.status === 'dead') throw new Error(job.last_error ?? 'The continuity check did not finish.');
				}
				if (!alive) return;
				if (!completed) throw new Error('The continuity check is still running. Its result will be saved when it finishes.');
				const latest = await api.latestScan(chapterId);
				if (!alive) return;
				setFindingsTargetChapterId(chapterId);
				setFindingsChapterId(chapterId);
				setFindings(latest.findings);
				setLastScan(latest.scan ? { chapterId, revision: latest.scan.chapter_revision } : null);
				setNotice(latest.scan?.scenes_failed
					? `The background check finished, but ${latest.scan.scenes_failed} scene${latest.scan.scenes_failed === 1 ? '' : 's'} could not be checked.`
					: latest.findings.length ? 'The background check finished. A few details may be worth another look.' : 'The background check finished with no clear conflicts.');
			} catch (cause) {
				if (alive) setError(cause instanceof Error ? cause.message : 'The background check could not be resumed.');
			} finally {
				if (alive) { setChecking(false); setScanProgress(null); }
				window.sessionStorage.removeItem(key);
			}
		}
		void resume();
		return () => { alive = false; };
	}, [activeChapterId, storyId]);

	useEffect(() => {
		if (!activeChapterId || activeChapterRevision === undefined || findingsTargetChapterId !== activeChapterId) return;
		let alive = true;
		api.latestScan(activeChapterId).then((result) => {
			if (!alive) return;
			setFindingsChapterId(activeChapterId);
			setFindings(result.scan?.chapter_revision === activeChapterRevision ? result.findings : []);
			setLastScan(result.scan ? { chapterId: activeChapterId, revision: result.scan.chapter_revision } : null);
			lastScannedWordsRef.current.set(activeChapterId, result.scan?.chapter_word_count ?? 0);
		}).catch(() => { if (alive) { setFindingsChapterId(activeChapterId); setFindings([]); setLastScan(null); } });
		return () => { alive = false; };
	}, [activeChapterId, activeChapterRevision, findingsTargetChapterId]);

	async function changeFindingChapter(chapterId: string) {
		if (!chapterId) return;
		setFindingsTargetChapterId(chapterId);
		setFindingsChapterId('');
		setFindings([]);
		try {
			const latest = await api.latestScan(chapterId);
			setFindingsChapterId(chapterId);
			setFindings(latest.findings);
			setLastScan(latest.scan ? { chapterId, revision: latest.scan.chapter_revision } : null);
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'Continuity history could not be loaded.'); }
	}

	useEffect(() => {
		const indexing = chapters.some((chapter) => chapter.index_status === 'pending' || chapter.index_status === 'indexing');
		if (!indexing && !bibleScanPending.length) return;
		let alive = true;
		const timer = window.setInterval(async () => {
			try {
				const latest = await api.storyIndexStatus(storyId);
				if (!alive) return;
				setIndexWorkerAlive(latest.worker_alive);
				setChapters((current) => current.map((chapter) => {
					const updated = latest.chapters.find((item) => item.id === chapter.id);
					return updated ? { ...chapter, index_status: updated.index_status, index_error: updated.index_error, bible_scan_revision: updated.bible_scan_revision } : chapter;
				}));
				const outcomes = bibleScanPending.map((target) => {
					const updated = latest.chapters.find((chapter) => chapter.id === target.id);
					if (!updated) return 'failed';
					if (updated.revision !== target.revision) return 'changed';
					if (updated.bible_scan_error) return 'failed';
					return updated.bible_scan_revision === target.revision ? 'complete' : 'pending';
				});
				if (bibleScanPending.length && outcomes.every((outcome) => outcome !== 'pending')) {
					const failedCount = outcomes.filter((outcome) => outcome === 'failed').length;
					const changedCount = outcomes.filter((outcome) => outcome === 'changed').length;
					const firstScanError = bibleScanPending
						.map((target) => latest.chapters.find((chapter) => chapter.id === target.id)?.bible_scan_error)
						.find(Boolean);
					setBibleScanPending([]);
					setBibleScanFailed(failedCount > 0);
					setBibleScanMessage(failedCount
						? `${failedCount} ${failedCount === 1 ? 'chapter scan failed' : 'chapter scans failed'}. ${firstScanError ?? 'Try again later.'}`
						: changedCount
							? `Scan finished, but ${changedCount} chapter ${changedCount === 1 ? 'changed' : 'chapters changed'} while it was running and was skipped. Scan again to review the latest text.`
							: 'Story Bible scan complete. Suggestions have been refreshed.');
					void refreshBible();
				}
			} catch { /* A later poll will retry. */ }
		}, 3500);
		return () => { alive = false; window.clearInterval(timer); };
	}, [chapters, storyId, refreshBible, bibleScanPending]);

	/** Guarded navigation: flush, then confirm if the save did not land. */
	const navigate = useCallback(async (href: string) => {
		await flushSaves();
		const chapterId = draftRef.current.chapterId;
		const saved = chapterId ? savedRef.current.get(chapterId) : undefined;
		const unsaved = Boolean(chapterId) && (!saved || saved.title !== draftRef.current.title || saved.content !== draftRef.current.content);
		if (unsaved) {
			const leave = await confirm({
				title: 'Leave with unsaved changes?',
				description: 'Your text is kept in this browser and will be recovered next time you open this chapter.',
				confirmLabel: 'Leave anyway',
			});
			if (!leave) return;
		}
		router.push(href);
	}, [flushSaves, confirm, router, draftRef, savedRef]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if ((event.metaKey || event.ctrlKey) && event.key === '.') {
				event.preventDefault();
				setPaneOpen((value) => !value);
			}
			if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'w') {
				event.preventDefault();
				openDeskPane('wiki');
			}
		};
		window.addEventListener('keydown', onKeyDown);
		return () => window.removeEventListener('keydown', onKeyDown);
	}, [navigate, storyId]);

	const selectChapter = useCallback(async (chapter: Chapter) => {
		try {
			if (activeChapter) {
				await persistChapter(activeChapter.id, draftTitle, draftContent);
				const saved = savedRef.current.get(activeChapter.id);
				if (!saved || saved.title !== draftTitle || saved.content !== draftContent) {
					setError('Your current chapter has changes that have not reached the server yet. It is still open here; try again before switching chapters.');
					return;
				}
			}
			const fullChapter = await api.chapter(chapter.id);
			const resolved = await resolveChapterDraft(fullChapter);
			revisionRef.current.set(chapter.id, fullChapter.revision);
			savedRef.current.set(chapter.id, { title: fullChapter.title, content: fullChapter.content ?? '' });
			setChapters((current) => current.map((item) => item.id === chapter.id ? fullChapter : item));
			setActiveId(chapter.id);
			setFindingsTargetChapterId(chapter.id);
			setHasUnsavedChanges(resolved.conflict !== null);
			setRecovered(resolved.recovered);
			setConflict(resolved.conflict);
			setSaveState(resolved.conflict
				? { status: 'conflict', serverRevision: fullChapter.revision, localContent: resolved.content }
				: { status: 'saved', revision: fullChapter.revision });
			window.sessionStorage.setItem(`stillroom-active-chapter:${storyId}`, chapter.id);
			setDraftTitle(resolved.title);
			setDraftContent(resolved.content);
			setError('');
		} catch (cause) {
			if (isUnauthorized(cause)) return;
			setError(isServiceUnavailable(cause)
				? "Stillroom can't open that chapter because the server is unreachable. Your current chapter is still open; try again when the connection returns."
				: cause instanceof Error ? cause.message : 'That chapter could not be opened.');
		}
	}, [activeChapter, draftTitle, draftContent, persistChapter, storyId, resolveChapterDraft, revisionRef, savedRef, setConflict, setHasUnsavedChanges, setSaveState]);

	async function addChapter() {
		try {
			if (activeChapter) {
				await persistChapter(activeChapter.id, draftTitle, draftContent);
				const saved = savedRef.current.get(activeChapter.id);
				if (!saved || saved.title !== draftTitle || saved.content !== draftContent) return;
			}
			const chapter = await api.createChapter(storyId);
			revisionRef.current.set(chapter.id, chapter.revision);
			savedRef.current.set(chapter.id, { title: chapter.title, content: chapter.content ?? '' });
			setChapters((current) => [...current, chapter]);
			setActiveId(chapter.id); setDraftTitle(chapter.title); setDraftContent(''); setFindings([]);
			setFindingsTargetChapterId(chapter.id); setHasUnsavedChanges(false);
			window.sessionStorage.setItem(`stillroom-active-chapter:${storyId}`, chapter.id);
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'Chapter could not be created.'); }
	}

	async function reorderChapterByDrop(chapterId: string, targetId: string, position: 'before' | 'after', targetArcId: string | null) {
		if (chapterId === targetId) return;
		const fromIndex = chapters.findIndex((item) => item.id === chapterId);
		if (fromIndex < 0) return;
		const moving = chapters[fromIndex];
		const reordered = [...chapters];
		reordered.splice(fromIndex, 1);
		const targetIndex = reordered.findIndex((item) => item.id === targetId);
		if (targetIndex < 0) return;
		reordered.splice(position === 'after' ? targetIndex + 1 : targetIndex, 0, moving);
		const orderChanged = reordered.some((item, index) => item.id !== chapters[index]?.id);
		const arcChanged = (moving.arc_id ?? null) !== targetArcId;
		if (!orderChanged && !arcChanged) return;
		try {
			if (arcChanged) await api.assignArc(storyId, targetArcId, [chapterId]);
			if (orderChanged) {
				const result = await api.reorderChapters(storyId, reordered.map((item) => item.id));
				setChapters(result.chapters.map((chapter) => chapter.id === chapterId ? { ...chapter, arc_id: targetArcId } : chapter));
			} else {
				setChapters((current) => current.map((chapter) => chapter.id === chapterId ? { ...chapter, arc_id: targetArcId } : chapter));
			}
			if (orderChanged || arcChanged) setFindings([]);
			if (arcChanged) setArcs(await api.arcs(storyId));
			setNotice(orderChanged ? 'Chapter order updated. Run a new continuity check to refresh earlier chapter comparisons.' : 'Chapter filed.');
		} catch (cause) {
			if (arcChanged) {
				setChapters(await api.chapters(storyId));
				setArcs(await api.arcs(storyId));
			}
			setError(cause instanceof Error ? cause.message : 'That chapter could not be moved.');
		}
	}

	async function moveActiveChapter(destinationStoryId: string) {
		if (!activeChapter || destinationStoryId === storyId) return;
		await persistChapter(activeChapter.id, draftTitle, draftContent);
		const saved = savedRef.current.get(activeChapter.id);
		if (!saved || saved.title !== draftTitle || saved.content !== draftContent) return;
		if (!await confirm({
			title: 'Move this chapter?',
			description: `“${activeChapter.title}” will move to the other story and this story's continuity checks will be cleared.`,
			confirmLabel: 'Move chapter',
		})) return;
		try {
			await api.moveChapter(activeChapter.id, destinationStoryId);
			window.sessionStorage.removeItem(`stillroom-active-chapter:${storyId}`);
			router.push(`/stories/${destinationStoryId}`);
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'Chapter could not be moved.'); }
	}

	async function openChapterHistory() {
		if (!activeChapter) return;
		setHistoryOpen(true);
		setHistoryDiff(null);
		setHistoryLoading(true);
		try { setChapterHistory(await api.chapterRevisions(activeChapter.id)); }
		catch (cause) { setError(cause instanceof Error ? cause.message : 'Version history could not be loaded.'); }
		finally { setHistoryLoading(false); }
	}

	async function saveCheckpoint() {
		if (!activeChapter) return;
		try {
			if (hasUnsavedChanges) await flushSaves();
			await api.checkpointChapter(activeChapter.id);
			setChapterHistory(await api.chapterRevisions(activeChapter.id));
			toast.success('Checkpoint saved. It will not be pruned.');
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'The checkpoint could not be saved.');
		}
	}

	async function compareVersions(first: number, second: number) {
		if (!activeChapter) return;
		const older = Math.min(first, second);
		const newer = Math.max(first, second);
		try {
			setHistoryDiff(await api.diffRevisions(activeChapter.id, older, newer));
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'Those versions could not be compared.');
		}
	}

	async function restoreChapterHistory(revision: ChapterRevisionSummary) {
		if (!activeChapter || !await confirm({
			title: 'Restore this version?',
			description: `Version ${revision.revision_number} replaces the text in the editor. Your current draft is pinned in history first.`,
			confirmLabel: 'Restore version',
		})) return;
		try {
			if (hasUnsavedChanges) await persistChapter(activeChapter.id, draftTitle, draftContent);
			const saved = savedRef.current.get(activeChapter.id);
			if (!saved || saved.title !== draftTitle || saved.content !== draftContent) throw new Error('The current draft could not be saved before restoring.');
			const updated = await api.restoreChapterRevision(activeChapter.id, revision.revision_number);
			revisionRef.current.set(updated.id, updated.revision);
			savedRef.current.set(updated.id, { title: updated.title, content: updated.content ?? '' });
			setDraftTitle(updated.title); setDraftContent(updated.content ?? '');
			setHasUnsavedChanges(false);
			setFindingsTargetChapterId(updated.id); setFindingsChapterId('');
			setChapters((current) => current.map((item) => item.id === updated.id ? updated : item));
			setHistoryOpen(false); setNotice(`Restored version ${revision.revision_number}.`);
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'That version could not be restored.'); }
	}

	async function keepMyVersion() {
		if (!conflict || !activeChapter) return;
		const chapterId = activeChapter.id;
		setConflict(null);
		revisionRef.current.set(chapterId, conflict.serverRevision);
		savedRef.current.set(chapterId, { title: conflict.serverTitle, content: conflict.serverContent });
		saveIdRef.current.delete(chapterId);
		await persistChapter(chapterId, conflict.localTitle, conflict.localContent);
		if (revisionRef.current.get(chapterId) !== conflict.serverRevision) toast.success('Your version was saved.');
	}

	async function reloadSavedVersion() {
		if (!conflict || !activeChapter) return;
		const ok = await confirm({
			title: 'Discard your local version?',
			description: 'The saved version replaces the text in this editor. Your local copy stays in this browser until you save again.',
			confirmLabel: 'Load saved version',
			destructive: true,
		});
		if (!ok) return;
		setDraftTitle(conflict.serverTitle);
		setDraftContent(conflict.serverContent);
		savedRef.current.set(activeChapter.id, { title: conflict.serverTitle, content: conflict.serverContent });
		revisionRef.current.set(activeChapter.id, conflict.serverRevision);
		await deleteDraft(activeChapter.id).catch(() => undefined);
		saveIdRef.current.delete(activeChapter.id);
		setConflict(null);
		setHasUnsavedChanges(false);
		setSaveState({ status: 'saved', revision: conflict.serverRevision });
	}

	function copyChangesForMerge() {
		setConflict(null);
		setSaveState({ status: 'dirty' });
		setHasUnsavedChanges(true);
		setNotice('Both versions are in this editor. Merge them by hand, then save.');
	}

	async function deleteChapter(chapter: Chapter) {
		if (!await confirm({
			title: 'Move this chapter to the trash?',
			description: `“${chapter.title}” can be restored from the trash for 30 days.`,
			confirmLabel: 'Move to trash',
			destructive: true,
		})) return;
		const deletedIndex = chapters.findIndex((item) => item.id === chapter.id);
		if (activeChapter?.id === chapter.id) {
			await persistChapter(chapter.id, draftTitle, draftContent);
			const saved = savedRef.current.get(chapter.id);
			if (!saved || saved.title !== draftTitle || saved.content !== draftContent) return;
		}
		try {
			const result = await api.deleteChapter(chapter.id);
			setChapters(result.chapters);
			revisionRef.current.delete(chapter.id);
			savedRef.current.delete(chapter.id);
			const lastChapter = result.chapters.at(-1);
			const maxNumber = lastChapter?.chapter_number ?? 1;
			setBibleScanStart((current) => Math.min(current, maxNumber));
			setBibleScanEnd((current) => Math.min(Math.max(current, bibleScanStart), maxNumber));
			if (activeChapter?.id === chapter.id) {
				const nextChapter = result.chapters[Math.min(deletedIndex, result.chapters.length - 1)];
				setFindings([]);
				if (nextChapter) {
					window.sessionStorage.setItem(`stillroom-active-chapter:${storyId}`, nextChapter.id);
					try {
						const fullChapter = await api.chapter(nextChapter.id);
						revisionRef.current.set(nextChapter.id, fullChapter.revision);
						savedRef.current.set(nextChapter.id, { title: fullChapter.title, content: fullChapter.content ?? '' });
						setChapters((current) => current.map((item) => item.id === nextChapter.id ? fullChapter : item));
						setActiveId(nextChapter.id);
						setFindingsTargetChapterId(nextChapter.id);
						setHasUnsavedChanges(false);
						setDraftTitle(fullChapter.title);
						setDraftContent(fullChapter.content ?? '');
					} catch {
						setActiveId('');
						setFindingsTargetChapterId('');
						setDraftTitle('');
						setDraftContent('');
						setError('Chapter deleted, but the next chapter could not be loaded. Refresh to reopen it.');
					}
				} else {
					setActiveId(''); setFindingsTargetChapterId(''); setDraftTitle(''); setDraftContent(''); setHasUnsavedChanges(false);
					window.sessionStorage.removeItem(`stillroom-active-chapter:${storyId}`);
				}
			}
			await refreshBible();
			setNotice('Chapter moved to the trash. Remaining chapters were renumbered.');
			await deleteDraft(chapter.id).catch(() => undefined);
			saveIdRef.current.delete(chapter.id);
			setError('');
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'The chapter could not be deleted.');
		}
	}

	async function importManuscript(event: ChangeEvent<HTMLInputElement>) {
		const file = event.target.files?.[0];
		event.target.value = '';
		if (!file) return;
		try {
			if (activeChapter) {
				await persistChapter(activeChapter.id, draftTitle, draftContent);
				const saved = savedRef.current.get(activeChapter.id);
				if (!saved || saved.title !== draftTitle || saved.content !== draftContent) return;
			}
			const result = await api.importManuscript(storyId, file.name, await file.text());
			for (const chapter of result.chapters) {
				revisionRef.current.set(chapter.id, chapter.revision);
			}
			setChapters((current) => [...current, ...result.chapters]);
			if (result.chapters[0]) await selectChapter(result.chapters[0]);
			setNotice('Manuscript imported. Story memory is updating in the background.');
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'The manuscript could not be imported.'); }
	}

	async function prepareExport() {
		if (!story) throw new Error('The story is still loading.');
		if (activeChapter) {
			await persistChapter(activeChapter.id, draftTitle, draftContent);
			const saved = savedRef.current.get(activeChapter.id);
			if (!saved || saved.title !== draftTitle || saved.content !== draftContent) {
				throw new Error('This chapter still has unsaved changes. Save it before exporting.');
			}
		}
	}

	async function changeStorySetting(changes: { external_analysis_enabled?: boolean; scan_interval_words?: number }): Promise<boolean> {
		if (!story) return false;
		try { setStory({ ...story, ...await api.updateStory(storyId, changes) }); setError(''); return true; }
		catch (cause) { setError(cause instanceof Error ? cause.message : 'Story settings could not be saved.'); return false; }
	}

	async function scanBibleRange() {
		if (!chapters.length || scanningBible || bibleScanPending.length) return;
		setScanningBible(true);
		setBibleScanMessage('');
		setBibleScanFailed(false);
		setError('');
		try {
			const result = await api.scanBibleRange(storyId, bibleScanStart, bibleScanEnd, bibleScanForce);
			setBibleScanPending(result.scheduled_chapters);
			setBibleScanMessage(result.scheduled_count
				? `Scanning ${result.scheduled_count} ${result.scheduled_count === 1 ? 'chapter' : 'chapters'}; ${result.skipped_count} skipped. No scans run automatically when you edit.`
				: `Nothing to scan. All ${result.skipped_count} chapters in this range are already up to date.`);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'The Story Bible scan could not be started.');
		} finally {
			setScanningBible(false);
		}
	}

	async function cancelScan(chapterId: string) {
		const jobId = window.sessionStorage.getItem(`stillroom-scan:${storyId}:${chapterId}`);
		if (!jobId) return;
		try { await api.cancelJob(jobId); setNotice('Cancelling after the current scene…'); }
		catch (cause) { setError(cause instanceof Error ? cause.message : 'The check could not be cancelled.'); }
	}

	async function retryIndex() {
		if (!activeChapter) return;
		try {
			await api.retryChapterIndex(activeChapter.id);
			setChapters((current) => current.map((item) => item.id === activeChapter.id ? { ...item, index_status: 'pending', index_error: null } : item));
			setError('');
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'Story memory could not be restarted.'); }
	}

	const showStoredScan = useCallback(async (chapterId: string, revision: number | undefined) => {
		if (revision === undefined) return false;
		try {
			const latest = await api.latestScan(chapterId);
			if (!latest.scan || latest.scan.chapter_revision !== revision) return false;
			setFindingsTargetChapterId(chapterId);
			setFindingsChapterId(chapterId);
			setFindings(latest.findings);
			setLastScan({ chapterId, revision: latest.scan.chapter_revision });
			lastScannedWordsRef.current.set(chapterId, latest.scan.chapter_word_count);
			return true;
		} catch { return false; }
	}, []);

	async function runCheck(automatic = false, force = false) {
		if (!activeChapter || scanBusyRef.current) return;
		const chapterId = activeChapter.id;
		let scannedRevision: number | undefined;
		scanBusyRef.current = true; setChecking(true); setError(''); setNotice('');
		try {
			if (savedRef.current.get(chapterId)?.content !== draftContent || savedRef.current.get(chapterId)?.title !== draftTitle) {
				await persistChapter(chapterId, draftTitle, draftContent);
			}
			const saved = savedRef.current.get(chapterId);
			if (!saved || saved.content !== draftContent || saved.title !== draftTitle) {
				throw new Error('The latest draft could not be saved, so no check was run.');
			}
			let ready = false;
			for (let attempt = 0; attempt < 30; attempt += 1) {
				const status = await api.chapterStatus(chapterId);
				setChapters((current) => current.map((item) => item.id === status.id ? { ...item, ...status } : item));
				if (status.index_status === 'indexed') { ready = true; break; }
				if (status.index_status === 'failed') throw new Error('Story memory could not be updated. Check the local Ollama embedding service.');
				await new Promise<void>((resolve) => window.setTimeout(resolve, 500));
			}
			if (!ready) throw new Error('Story memory is taking longer than expected. Try the check again shortly.');
			scannedRevision = revisionRef.current.get(chapterId);
			const queued = await api.queueScan(chapterId, force);
			window.sessionStorage.setItem(`stillroom-scan:${storyId}:${chapterId}`, queued.job_id);
			setNotice('The check is running in the background. You can keep writing.');
			let completed = false;
			for (let attempt = 0; attempt < 600; attempt += 1) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, 1000));
				const job = await api.job(queued.job_id);
				setScanProgress(job.progress);
				if (job.status === 'succeeded') { completed = true; break; }
				if (job.status === 'cancelled') throw new Error('The continuity check was cancelled.');
				if (job.status === 'dead') throw new Error(job.last_error ?? 'The continuity check failed.');
			}
			if (!completed) throw new Error('The continuity check is taking longer than expected. Its result will still be saved when it finishes.');
			const latest = await api.latestScan(chapterId);
			setFindingsTargetChapterId(chapterId);
			setFindingsChapterId(chapterId);
			setFindings(latest.findings);
			setLastScan(latest.scan ? { chapterId, revision: latest.scan.chapter_revision } : null);
			lastScannedWordsRef.current.set(chapterId, latest.scan?.chapter_word_count ?? words);
			setNotice(automatic
				? 'Your scheduled continuity check is complete.'
				: latest.scan?.scenes_failed
					? `${latest.scan.scenes_failed} scene${latest.scan.scenes_failed === 1 ? '' : 's'} could not be checked; the rest of the scan is saved. Run again to retry them.`
					: latest.scan?.chapter_revision === revisionRef.current.get(chapterId)
						? latest.findings.length ? 'A few details may be worth another look.' : 'No clear continuity conflicts found in earlier chapters.'
						: 'The chapter changed while it was being checked. Run the check again to review the latest text.');
		} catch (cause) {
			// The provider may have answered and saved the scan even when the browser
			// lost the response, so look for a stored result before reporting a failure.
			let recovered = await showStoredScan(chapterId, scannedRevision ?? revisionRef.current.get(chapterId));
			for (let attempt = 0; !recovered && attempt < 3; attempt += 1) {
				await new Promise<void>((resolve) => window.setTimeout(resolve, 1500));
				recovered = await showStoredScan(chapterId, scannedRevision ?? revisionRef.current.get(chapterId));
			}
			if (recovered) {
				setNotice('The check finished and its findings were saved, but the browser lost the response. They are shown below.');
			} else {
				if (cause instanceof ApiRequestError && cause.status === 429 && !cause.message.includes('daily free-model allowance')) {
					setCheckRetryCountdown(cause.retryAfterSeconds ?? 8);
				}
				setError(cause instanceof Error ? cause.message.replace(/ \(\d+\)$/, '') : 'The continuity check could not be completed.');
			}
		} finally {
			scanBusyRef.current = false;
			setChecking(false);
			setScanProgress(null);
			window.sessionStorage.removeItem(`stillroom-scan:${storyId}:${chapterId}`);
		}
	}

	useEffect(() => {
		if (!story?.external_analysis_enabled || !activeChapter || activeChapter.index_status !== 'indexed' || !earlierChaptersReady || story.scan_interval_words <= 0) return;
		const last = lastScannedWordsRef.current.get(activeChapter.id) ?? 0;
		if (words - last >= story.scan_interval_words) void runCheck(true);
		// Checking is intentionally tied to the selected chapter's word-count interval.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [words, activeChapter?.id, activeChapter?.index_status, earlierChaptersReady, story?.scan_interval_words, story?.external_analysis_enabled]);

	async function assignArc(chapterId: string, arcId: string | null) {
		const previous = chapters;
		setChapters((current) => current.map((chapter) => (chapter.id === chapterId ? { ...chapter, arc_id: arcId } : chapter)));
		try {
			await api.assignArc(storyId, arcId, [chapterId]);
			setArcs(await api.arcs(storyId));
		} catch (cause) {
			setChapters(previous);
			toast.error(cause instanceof Error ? cause.message : 'That chapter could not be moved.');
		}
	}

	async function createArc(name: string) {
		try {
			await api.createArc(storyId, name);
			setArcs(await api.arcs(storyId));
			toast.success(`“${name}” added. Assign chapters from the rail.`);
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : 'That arc could not be created.');
		}
	}

	async function renameArc(arcId: string, name: string) {
		const previous = arcs;
		setArcs((current) => current.map((arc) => arc.id === arcId ? { ...arc, name } : arc));
		try {
			await api.updateArc(arcId, { name });
			setArcs(await api.arcs(storyId));
			toast.success(`Arc renamed to “${name}”.`);
		} catch (cause) {
			setArcs(previous);
			toast.error(cause instanceof Error ? cause.message : 'That arc could not be renamed.');
		}
	}

	async function openBibleSource(entry: BibleEntry) {
		if (!entry.source_chapter_id) return;
		const source = chapters.find((item) => item.id === entry.source_chapter_id);
		if (!source) return;
		try {
			const full = await api.chapter(source.id);
			await selectChapter(source);
			if (!entry.source_quote) return;
			window.setTimeout(() => {
				const editor = editorRef.current;
				const offset = (full.content ?? '').indexOf(entry.source_quote ?? '');
				if (!editor || offset < 0) return;
				editor.focusRange(offset, offset + (entry.source_quote?.length ?? 0));
			}, 0);
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'Source chapter could not be opened.'); }
	}

	async function setThread(entry: BibleEntry, state: 'open' | 'resolved') {
		try {
			const updated = await api.updateThread(entry.id, state);
			setEntries((current) => current.map((item) => item.id === entry.id ? updated : item));
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'The thread status could not be changed.'); }
	}

	async function markIntentional(finding: ContinuityFinding) {
		try {
			await api.markIntentional(finding.id);
			setFindings((current) => current.map((item) => item.id === finding.id ? { ...item, intentional: true, review_status: 'dismissed' } : item));
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'The flag could not be updated.'); }
	}

	async function reviewFinding(finding: ContinuityFinding, reviewStatus: 'open' | 'resolved' | 'dismissed') {
		try {
			const updated = await api.reviewFinding(finding.id, reviewStatus);
			setFindings((current) => current.map((item) => item.id === finding.id ? { ...item, ...updated } : item));
		} catch (cause) { setError(cause instanceof Error ? cause.message : 'Finding status could not be changed.'); }
	}

	function locateLine(lineNumber: number) {
		editorRef.current?.focusLine(lineNumber);
	}

	function jumpToStyleIssue(issue: StyleIssue) {
		editorRef.current?.focusRange(issue.start, issue.end);
	}

	function dismissStyleIssue(issue: StyleIssue) {
		setDismissedStyleIds((current) => new Set(current).add(issue.id));
	}

	function dismissStylePattern(issue: StyleIssue) {
		setDismissedStylePatterns((current) => new Set(current).add(issue.patternId));
	}

	function resetStyleDismissals() {
		setDismissedStyleIds(new Set());
		setDismissedStylePatterns(new Set());
	}

	async function openSearchHit(chapterId: string, line: number) {
		const target = chapters.find((item) => item.id === chapterId);
		if (!target) return;
		await selectChapter(target);
		window.setTimeout(() => {
			editorRef.current?.focusLine(line);
			closeDesk();
		}, 60);
	}

	async function openFindingLine(finding: ContinuityFinding) {
		if (findingsTargetChapterId !== activeId) {
			const target = chapters.find((item) => item.id === findingsTargetChapterId);
			if (!target) return;
			await selectChapter(target);
		}
		window.setTimeout(() => locateLine(finding.draft_line), 0);
	}

	function openEntity(entityId: string) {
		setDeskEntityId(entityId);
		setDeskFocusKey((value) => value + 1);
		setPane('wiki');
		setPaneOpen(true);
		setMobileDeskOpen(true);
		setFocusMode(false);
	}

	function handleFindingAction(finding: ContinuityFinding, action: 'resolve' | 'dismiss' | 'intentional') {
		if (action === 'intentional') void markIntentional(finding);
		else void reviewFinding(finding, action === 'resolve' ? 'resolved' : 'dismissed');
	}

	async function openFindingEvidence(finding: ContinuityFinding) {
		if (!finding.earlier_chapter_id) return;
		const target = chapters.find((chapter) => chapter.id === finding.earlier_chapter_id);
		if (!target) return;
		try {
			await selectChapter(target);
			window.setTimeout(async () => {
				try {
					const full = await api.chapter(target.id);
					const offset = (full.content ?? '').indexOf(finding.earlier_quote);
					if (offset >= 0) editorRef.current?.focusRange(offset, offset + finding.earlier_quote.length);
				} catch (cause) {
					setError(cause instanceof Error ? cause.message : 'That earlier passage could not be opened.');
				}
			}, 80);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : 'That earlier chapter could not be opened.');
		}
	}

	if (loading) return <StudioSkeleton />;
	if (loadFailure) {
		return <ServiceUnavailable
			title={loadFailure.unavailable ? "Stillroom can't reach its server." : "Stillroom couldn't open this story."}
			description={loadFailure.unavailable
				? "The writing desk couldn't be loaded because the connection to the server failed. This is usually temporary."
				: loadFailure.message}
			onRetry={() => {
				setError('');
				setLoadFailure(null);
				setLoading(true);
				setReloadKey((value) => value + 1);
			}}
		/>;
	}
	if (!story) return <main className="quiet-loading"><p>{error || 'This story is not available.'}</p><button className="text-button" onClick={() => router.push("/dashboard")}>Back to stories</button></main>;

	const savedScanReady = lastScan !== null && activeChapter !== null && lastScan.chapterId === activeChapter.id && lastScan.revision === activeChapter.revision;
	const threads = entries.filter((entry) => entry.category === 'plot_thread' && entry.status !== 'dismissed');
	const chapterMentions = activeChapter ? entries.filter((entry) => entry.source_chapter_id === activeChapter.id && entry.category !== 'plot_thread') : [];
	const openThreads = threads.filter((item) => item.thread_state === 'open').length;

	// A selection in the manuscript is enough to start an entry, a fact, or a thread.
	const openCapture = (mode: CaptureMode) => {
		if (!activeChapter || !selection) return;
		setCapture({ mode, text: selection.text.slice(0, 1000), line: selection.line });
	};

	return (
		<main id="main-content" tabIndex={-1} className={'studio-shell' + (focusMode ? ' focus-mode' : '')}>
			<aside className="chapter-rail">
				<div className="rail-brand-row"><button className="wordmark" onClick={() => void navigate("/dashboard")}><span className="wordmark-icon">s</span>stillroom</button><button className="back-link" onClick={() => void navigate("/dashboard")} aria-label="Back to stories">←</button></div>
				<div className="book-label">YOUR STORY</div><div className="rail-story-title" title={story.title}>{story.title}</div>
				<div className="chapter-list-heading"><span>CHAPTERS</span><span>{chapters.length}</span></div>
				<ChapterRail
					chapters={chapters}
					arcs={arcs}
					activeId={activeId}
					onSelect={(chapter) => void selectChapter(chapter)}
					onReorder={(chapterId, targetId, position, targetArcId) => void reorderChapterByDrop(chapterId, targetId, position, targetArcId)}
					onDelete={(chapter) => void deleteChapter(chapter)}
					onAssign={(chapterId, arcId) => void assignArc(chapterId, arcId)}
					onCreateArc={createArc}
					onRenameArc={renameArc}
				/>
				<button className="new-chapter-button" onClick={() => void addChapter()}>＋ <span>New chapter</span></button>
				<div className="rail-footer"><button className="rail-settings-link" onClick={() => void navigate(`/settings?section=ai&story=${encodeURIComponent(storyId)}`)}>⚙ AI &amp; API settings</button><ThemeToggle compact /></div>
			</aside>

			<section className="writing-column">
				<header className="studio-topbar">
					<div className="studio-breadcrumb"><button className="text-button" onClick={() => void navigate("/dashboard")}>Stories</button><span>/</span><span>{story.title}</span></div>
					<div className="mobile-chapter-row">{chapters.length > 0 && <label className="mobile-chapter-picker"><span className="sr-only">Chapter</span><select value={activeId ?? ''} onChange={(event) => { const next = chapters.find((chapter) => chapter.id === event.target.value); if (next) void selectChapter(next); }}>{chapters.map((chapter) => <option key={chapter.id} value={chapter.id}>{String(chapter.chapter_number).padStart(2, '0')} · {chapter.title}</option>)}</select></label>}<button className="mobile-new-chapter" onClick={() => void addChapter()} aria-label="New chapter">＋</button></div>
					<div className="studio-actions">{(() => {
						const status = saveStatus(saveState);
						const isError = status.tone === 'error';
						return (
							<span className={'save-state save-' + status.tone} role={isError ? 'alert' : 'status'} aria-live={isError ? 'assertive' : 'polite'}>
								{status.label}
								{(saveState.status === 'error' || saveState.status === 'conflict') && <button className="text-button" onClick={() => void flushSaves()}>Retry</button>}
							</span>
						);
					})()}
						<button className="studio-wiki-link" onClick={() => void navigate(`/stories/${storyId}/wiki`)} aria-label="Open the full story wiki">
							<span aria-hidden="true">◇</span><span className="studio-wiki-label">Full wiki</span>
						</button>
						<button className={'desk-toggle' + (paneOpen ? ' is-open' : '')} onClick={toggleDesk} aria-expanded={paneOpen} aria-controls="chapter-desk">
							<span aria-hidden="true">▤</span><span className="desk-toggle-label">Desk</span>
						</button>
						<span className="studio-theme"><ThemeToggle compact /></span>
						<details className="mobile-file-menu" ref={storyMenuRef}>
							<summary aria-label="Story menu" title="Story menu">⋯</summary>
							<div>
								<button className="menu-item" onClick={() => { setFocusMode((value) => !value); closeStoryMenu(); }}>{focusMode ? '◱ Exit focus mode' : '◱ Focus mode'}</button>
								<button className="menu-item menu-settings" onClick={() => { closeStoryMenu(); void navigate(`/settings?section=ai&story=${encodeURIComponent(storyId)}`); }}>⚙ AI &amp; API settings</button>
								{activeChapter && otherStories.length > 0 && (
									<label className="menu-field">Move chapter to
										<select defaultValue="" onChange={(event) => { if (event.target.value) void moveActiveChapter(event.target.value); event.target.value = ''; closeStoryMenu(); }}>
											<option value="">Choose a story…</option>
											{otherStories.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
										</select>
									</label>
								)}
								<span className="menu-separator" aria-hidden="true" />
								<label className="import-button">↥ Import .txt or .md<input type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" onChange={(event) => { closeStoryMenu(); void importManuscript(event); }} /></label>
								<button className="import-button" onClick={() => setExportOpen(true)}>↓ Export manuscript</button>
							</div>
						</details>
					</div>
				</header>
				{error && <div className="studio-notice error-notice" role="alert">{error}</div>}
				{notice && <div className="studio-notice" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice('')}>×</button></div>}
				{!activeChapter ? <div className="first-chapter"><div className="first-chapter-flower">✳</div><div className="eyebrow">A BLANK PAGE, ON PURPOSE</div><h1>Begin wherever you are.</h1><p>No prompts, no generated prose. Just your manuscript and a careful memory for its details.</p><button className="button button-primary" onClick={() => void addChapter()}>Start the first chapter</button></div> : <>
					<div className="editor-toolbar"><div className="chapter-kicker">CHAPTER {String(activeChapter.chapter_number).padStart(2, '0')}</div><div className="editor-toolbar-right"><span>{editorPreferences.wordGoal > 0 ? `${words.toLocaleString()} / ${editorPreferences.wordGoal.toLocaleString()} words` : `${words.toLocaleString()} words`}</span><EditorPreferencesMenu preferences={editorPreferences} onChange={updateEditorPreferences} /><button className="text-button history-trigger" onClick={() => void openChapterHistory()}>Version history</button><span className={'index-indicator index-' + activeChapter.index_status}>{activeChapter.index_status === 'indexed' ? 'Memory ready' : activeChapter.index_status === 'failed' ? 'Memory paused' : indexWorkerOffline ? 'Indexer offline' : 'Updating memory'}</span></div></div>
					{activeChapter.index_status === 'failed' && <div className="index-error">Story memory could not update. Check that the local Ollama embedding service is running. <button className="text-button" onClick={() => void retryIndex()}>Try again</button></div>}
					{indexWorkerOffline && <div className="index-error">Story memory is queued, but the background indexing worker is offline. Start it with <code>make worker</code>; the queued chapter will be picked up automatically.</div>}
					<div className="editor-page">
						<input className="chapter-title-input" aria-label="Chapter title" value={draftTitle} onChange={(event) => { draftEditVersionRef.current += 1; draftRef.current = { ...draftRef.current, chapterId: activeChapter.id, title: event.target.value }; setHasUnsavedChanges(true); setDraftTitle(event.target.value); }} onBlur={() => void persistChapter(activeChapter.id, draftTitle, draftContent)} placeholder="Chapter title" maxLength={200} />
						<div className="editor-rule" />
						<EditorFormatBar activeFormat={pendingFormat} onFormat={(command, color) => editorRef.current?.applyFormat(command, color)} />
						<ManuscriptEditor
							ref={editorRef}
							chapterId={activeChapter.id}
							value={draftContent}
							onChange={(content) => {
								draftEditVersionRef.current += 1;
								draftRef.current = { ...draftRef.current, chapterId: activeChapter.id, content };
								setHasUnsavedChanges(true);
								setDraftContent(content);
							}}
							onSelectionChange={setSelection}
							onPendingFormat={setPendingFormat}
							onBlur={() => void persistChapter(activeChapter.id, draftTitle, editorRef.current?.getValue() ?? draftContent)}
							preferences={editorPreferences}
							entities={wikiEntities}
							findings={currentFindings}
							styleIssues={pane === 'style' && paneOpen ? styleIssues : undefined}
							onStyleIssue={jumpToStyleIssue}
							onOpenEntity={openEntity}
							onFindingAction={handleFindingAction}
							onOpenEvidence={(finding) => void openFindingEvidence(finding)}
							ariaLabel="Chapter manuscript"
						/>
						{activeChapter.index_status === 'indexing' && <div className="indexing-note"><span className="tiny-spinner" /> Story memory is quietly catching up.</div>}
						{selection && (
							<div className="selection-actions" role="toolbar" aria-label="Capture the selected passage">
								<span className="selection-label">Line {selection.line} selected</span>
								<button className="text-button" onClick={() => openCapture('entity')}>Add to wiki</button>
								<button className="text-button" onClick={() => openCapture('fact')}>Add fact</button>
								<button className="text-button" onClick={() => openCapture('thread')}>Add thread</button>
								<button className="text-button subtle" onClick={() => setSelection(null)}>Dismiss</button>
							</div>
						)}
					</div>
					<footer className="editor-footer"><span>Autosaves after a short pause · Ctrl/Cmd+S saves now</span><span>Stillroom does not generate story text.</span></footer>
				</>}
			</section>

			<CommandPalette
				storyId={storyId}
				chapters={chapters}
				onChapter={(chapterId) => {
					const target = chapters.find((chapter) => chapter.id === chapterId);
					if (target) void selectChapter(target);
				}}
				onQuietView={() => setFocusMode((value) => !value)}
				onSearchHit={(chapterId, line) => void openSearchHit(chapterId, line)}
				extra={[
					{ label: 'Ask your story', hint: 'Cited answer', run: () => { openDeskPane('find'); setAskFocus((value) => value + 1); } },
					{ label: 'Run continuity check', hint: checking ? 'Checking…' : 'Current chapter', run: () => void runCheck(false, true) },
					{ label: 'Add selected passage to wiki', hint: selection ? 'From selection' : 'Select text first', run: () => openCapture('entity') },
					{ label: 'Add fact from selection', hint: selection ? 'From selection' : 'Select text first', run: () => openCapture('fact') },
					{ label: 'Add thread from selection', hint: selection ? 'From selection' : 'Select text first', run: () => openCapture('thread') },
					{ label: `Line focus: ${editorPreferences.focusMode ? 'on' : 'off'}`, hint: 'Toggle', run: () => updateEditorPreferences({ ...editorPreferences, focusMode: !editorPreferences.focusMode }) },
					{ label: `Typewriter mode: ${editorPreferences.typewriter ? 'on' : 'off'}`, hint: 'Toggle', run: () => updateEditorPreferences({ ...editorPreferences, typewriter: !editorPreferences.typewriter }) },
					{ label: `Editor theme: ${editorPreferences.theme}`, hint: 'Cycle paper, sepia, night', run: () => updateEditorPreferences({ ...editorPreferences, theme: editorPreferences.theme === 'paper' ? 'sepia' : editorPreferences.theme === 'sepia' ? 'night' : 'paper' }) },
				]}
			/>

			{!focusMode && paneOpen && <aside id="chapter-desk" className={'insights-pane' + (mobileDeskOpen ? ' is-mobile-open' : '')} style={{ width: paneWidth }}>
				<button className="pane-mobile-close" aria-label="Close the desk" title="Close the desk" onClick={closeDesk}>×</button>
				<button
					className="pane-resize"
					aria-label="Resize the desk"
					title="Drag to resize"
					onPointerDown={(event) => {
						const startX = event.clientX;
						const startWidth = paneWidth;
						const move = (moveEvent: PointerEvent) => setPaneWidth(Math.min(Math.max(startWidth - (moveEvent.clientX - startX), 320), 720));
						const up = () => {
							window.removeEventListener('pointermove', move);
							window.removeEventListener('pointerup', up);
							setPaneWidth((width) => {
								window.localStorage.setItem('stillroom:pane-width', String(width));
								return width;
							});
						};
						window.addEventListener('pointermove', move);
						window.addEventListener('pointerup', up);
					}}
				/>
				<div className="insights-heading"><div><div className="eyebrow">THE STORY, REMEMBERED</div><h2>Chapter desk</h2></div><span className="provider-status">{story.external_analysis_enabled ? 'AI checks on' : 'AI checks off'}</span></div>
				<div className="pane-tabs" role="tablist" aria-label="Chapter desk pages">
					<button role="tab" aria-selected={pane === 'notes'} className={pane === 'notes' ? 'active' : ''} onClick={() => setPane('notes')}>Desk</button>
					<button role="tab" aria-selected={pane === 'wiki'} className={pane === 'wiki' ? 'active' : ''} onClick={() => setPane('wiki')}>Wiki <span>{wikiEntities.length}</span></button>
					<button role="tab" aria-selected={REVIEW_PANES.has(pane)} className={REVIEW_PANES.has(pane) ? 'active' : ''} onClick={() => setPane('findings')}>Review <span>{currentFindings.filter((item) => item.review_status === 'open').length}</span></button>
					<button role="tab" aria-selected={pane === 'threads'} className={pane === 'threads' ? 'active' : ''} onClick={() => setPane('threads')}>Threads <span>{openThreads}</span></button>
					<button role="tab" aria-selected={pane === 'find'} className={pane === 'find' ? 'active' : ''} onClick={() => setPane('find')}>Find</button>
				</div>
				{REVIEW_PANES.has(pane) && (
					<div className="review-subtabs" role="tablist" aria-label="Review pages">
						<button role="tab" aria-selected={pane === 'findings'} className={pane === 'findings' ? 'active' : ''} onClick={() => setPane('findings')}>Findings <span>{currentFindings.length}</span></button>
						<button role="tab" aria-selected={pane === 'mentions'} className={pane === 'mentions' ? 'active' : ''} onClick={() => setPane('mentions')}>Mentions <span>{chapterMentions.length}</span></button>
						<button role="tab" aria-selected={pane === 'style'} className={pane === 'style' ? 'active' : ''} onClick={() => setPane('style')}>Style</button>
						<button role="tab" aria-selected={pane === 'recap'} className={pane === 'recap' ? 'active' : ''} onClick={() => setPane('recap')}>Recap</button>
					</div>
				)}
				<div className="pane-content">
					{pane === 'notes' && <section className="notes-pane desk-cockpit">
						<section className="desk-hero">
							<div className="desk-hero-top">
								<div className="desk-orb"><span>{activeChapter ? String(activeChapter.chapter_number).padStart(2, '0') : '—'}</span><small>chapter</small></div>
								<div><div className="eyebrow">OPEN ON THE DESK</div><h2>{activeChapter ? activeChapter.title : 'No chapter open'}</h2><p>{chapterMentions.length} remembered {chapterMentions.length === 1 ? 'detail' : 'details'} · {openThreads} open {openThreads === 1 ? 'loop' : 'loops'}</p></div>
							</div>
							<div className="desk-progress"><span><b>{words.toLocaleString()}</b> words this chapter</span>{editorPreferences.wordGoal > 0 ? <><span>{Math.min(100, Math.round((words / editorPreferences.wordGoal) * 100))}% of daily goal</span><i><b style={{ width: `${Math.min(100, (words / editorPreferences.wordGoal) * 100)}%` }} /></i></> : <span>Set a daily goal in the ⋯ menu</span>}</div>
						</section>
						<div className="desk-actions">
							<button onClick={() => openDeskPane('findings')}><span>⚑</span><b>Review</b><small>{currentFindings.filter((item) => item.review_status === 'open').length} open</small></button>
							<button onClick={() => openDeskPane('wiki')}><span>✳</span><b>Wiki</b><small>{wikiEntities.length} entries</small></button>
							<button onClick={() => openDeskPane('threads')}><span>↝</span><b>Threads</b><small>{openThreads} open</small></button>
							<button onClick={() => void runCheck(false, true)} disabled={checking}><span>◎</span><b>Check</b><small>{checking ? 'reading…' : 'this draft'}</small></button>
						</div>
						{chapterMentions.length > 0 && <section className="desk-card desk-cast"><header><span>IN THIS CHAPTER</span><button onClick={() => openDeskPane('wiki')}>See all →</button></header><div className="desk-chips">{chapterMentions.slice(0, 16).map((entry) => <button key={entry.id} onClick={() => { setPane('wiki'); setPaneOpen(true); }}><span className={`chip-dot tone-${entry.category}`} />{entry.name}</button>)}</div></section>}
						<section className="desk-card">
							<header><span>OPEN LOOPS</span><button onClick={() => setPane('threads')}>All {threads.length} →</button></header>
							{threads.filter((entry) => entry.thread_state !== 'resolved').slice(0, 3).map((entry) => <article className="desk-loop" key={entry.id}><span className="loop-mark">↝</span><div><strong>{entry.name}</strong><p>{entry.description || 'Waiting to be paid off.'}</p></div><button aria-label={`Resolve ${entry.name}`} onClick={() => void setThread(entry, 'resolved')}>✓</button></article>)}
							{openThreads === 0 && <p className="desk-empty">No loose promises. The story is tidy.</p>}
						</section>
						<details className="desk-controls">
							<summary><span>Story controls</span><small>{story.external_analysis_enabled ? 'AI checks on' : 'Local only'}</small><i>+</i></summary>
							<label className="story-analysis-toggle">
								<span><strong>Allow external AI analysis</strong><small>Chapter text and relevant earlier passages go to your selected API host.</small></span>
								<input type="checkbox" checked={story.external_analysis_enabled} onChange={(event) => void changeStorySetting({ external_analysis_enabled: event.target.checked })} />
							</label>
							<label className="ai-field">
								<span>Automatic check interval</span>
								<select value={story.scan_interval_words} disabled={!story.external_analysis_enabled} onChange={(event) => void changeStorySetting({ scan_interval_words: Number(event.target.value) })}>
									<option value={0}>Off · check manually</option>
									<option value={500}>Every 500 new words</option>
									<option value={1000}>Every 1,000 new words</option>
									<option value={1500}>Every 1,500 new words</option>
									<option value={3000}>Every 3,000 new words</option>
								</select>
							</label>
							<div className="ai-privacy-note"><strong>Privacy</strong><p>External analysis is limited to this story. Local indexing stays on Ollama.</p></div>
							<section className="ai-usage-panel">
								<div className="pane-section-title"><strong>AI usage this month</strong><span>{aiUsage ? `${aiUsage.calls} ${aiUsage.calls === 1 ? 'call' : 'calls'}` : 'No calls yet'}</span></div>
								<dl className="notes-stats"><div><dt>Spent</dt><dd>{aiUsage ? `$${aiUsage.spent_usd.toFixed(2)}` : '$0.00'}</dd></div><div><dt>Tokens</dt><dd>{aiUsage ? (aiUsage.input_tokens + aiUsage.output_tokens).toLocaleString() : '0'}</dd></div></dl>
							</section>
						</details>
						<details className="desk-controls">
							<summary><span>Read a range</span><small>Finds proposals</small><i>+</i></summary>
							<div className="bible-scan-range"><label><span>From</span><select value={bibleScanStart} onChange={(event) => setBibleScanStart(Number(event.target.value))}>{chapters.map((chapter) => <option key={chapter.id} value={chapter.chapter_number}>{chapter.chapter_number}. {chapter.title}</option>)}</select></label><label><span>Through</span><select value={bibleScanEnd} onChange={(event) => setBibleScanEnd(Number(event.target.value))}>{chapters.map((chapter) => <option key={chapter.id} value={chapter.chapter_number}>{chapter.chapter_number}. {chapter.title}</option>)}</select></label></div>
							<button className="button button-bible-scan" onClick={() => void scanBibleRange()} disabled={!chapters.length || hasUnsavedChanges || scanningBible || bibleScanPending.length > 0 || bibleScanStart > bibleScanEnd}>{scanningBible ? 'Queueing scan…' : 'Read range'}</button>
							<label className="bible-scan-force"><input type="checkbox" checked={bibleScanForce} onChange={(event) => setBibleScanForce(event.target.checked)} /><span>Read unchanged chapters again</span></label>
							{bibleScanMessage && <p className={`bible-scan-message${bibleScanFailed ? ' is-error' : ''}`} role="status">{bibleScanMessage}</p>}
						</details>
					</section>}
					{pane === 'wiki' && <StoryWikiPeek key={`${deskEntityId ?? "all"}:${deskFocusKey}`} storyId={storyId} entities={wikiEntities} focusEntityId={deskEntityId} />}

					{pane === 'threads' && <section className="threads-pane">
						<div className="threads-pane-head"><div><div className="eyebrow">PROMISES IN PLAY</div><h2>Threads</h2></div><span>{openThreads} open · {threads.length - openThreads} paid off</span></div>
						<p className="pane-hint">Every setup is a promise. Resolve it when the chapter pays it off.</p>
						{threads.length ? threads.map((entry) => <article className={'thread-card' + (entry.thread_state === 'resolved' ? ' resolved' : '')} key={entry.id}><div className="thread-status">{entry.thread_state === 'resolved' ? 'Paid off' : 'Still open'}</div><h3>{entry.name}</h3><p>{entry.description || 'No details yet.'}</p><div className="bible-entry-actions"><button className="text-button" onClick={() => void setThread(entry, entry.thread_state === 'resolved' ? 'open' : 'resolved')}>{entry.thread_state === 'resolved' ? 'Reopen' : 'Mark paid off'}</button>{entry.source_chapter_id && <button className="text-button subtle" onClick={() => void openBibleSource(entry)}>Open source</button>}</div></article>) : <div className="pane-empty">No threads yet. Capture one from a selected passage.</div>}
					</section>}
{pane === 'find' && <StorySearch storyId={storyId} chapters={chapters} arcs={arcs} focusAsk={askFocus} onOpen={(chapterId, line) => void openSearchHit(chapterId, line)} />}
					{pane === 'style' && <StylePanel report={styleReport} issues={styleIssues} dismissedCount={dismissedStyleCount} onJump={jumpToStyleIssue} onDismiss={dismissStyleIssue} onDismissPattern={dismissStylePattern} onReset={resetStyleDismissals} />}
					{pane === 'recap' && (activeChapter ? <RecapPanel key={activeChapter.id} storyId={storyId} chapter={activeChapter} arcs={arcs} onOpenCitation={(chapterId, line) => void openSearchHit(chapterId, line)} /> : <div className="pane-empty">Choose a chapter to see its synopsis.</div>)}
					{pane === 'mentions' && <NameCandidatesPanel
						storyId={storyId}
						chapter={activeChapter ? { id: activeChapter.id, chapter_number: activeChapter.chapter_number, title: activeChapter.title } : null}
						onOpenEntity={() => openDeskPane('wiki')}
					/>}
					{pane === 'findings' && <section>
						<div className="pane-section-title continuity-title">
							<strong>Continuity findings <span className="finding-count">{currentFindings.filter((item) => item.review_status === 'open').length}</span></strong>
							<select className="finding-filter" aria-label="Choose chapter findings" value={findingsTargetChapterId || activeId} onChange={(event) => void changeFindingChapter(event.target.value)}><option value="" disabled>Select chapter</option>{chapters.map((item) => <option key={item.id} value={item.id}>Ch. {item.chapter_number}</option>)}</select>
							<select className="finding-filter" aria-label="Filter continuity findings" value={findingFilter} onChange={(event) => setFindingFilter(event.target.value as typeof findingFilter)}><option value="open">Open</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option><option value="all">All</option></select>
							<button className="button button-check" disabled={!activeChapter || findingsTargetChapterId !== activeId || !story.external_analysis_enabled || !earlierChaptersReady || activeChapter.index_status !== 'indexed' || checking || checkRetryCountdown > 0} onClick={() => void runCheck()}>
								{checking ? <><span className="tiny-spinner" /> {scanProgress?.scenes_total ? `Checking ${scanProgress.scenes_done ?? 0}/${scanProgress.scenes_total}…` : 'Checking…'}</> : checkRetryCountdown > 0 ? `Retry in ${checkRetryCountdown}s` : 'Check draft'}
							</button>
							{checking && activeChapter && <button className="text-button" onClick={() => void cancelScan(activeChapter.id)}>Cancel</button>}
						</div>
						<p className="pane-hint">{findingsTargetChapterId !== activeId ? 'You are viewing saved findings for another chapter. Select the open chapter to run a new check.' : !story.external_analysis_enabled ? 'Enable AI checks in AI settings to review this draft.' : !earlierChapters.length ? 'Add an earlier chapter to compare against.' : !earlierChaptersReady ? 'Waiting for earlier chapters to finish indexing.' : activeChapter?.index_status !== 'indexed' ? 'This chapter is still being indexed.' : 'Potential conflicts pair a line in this draft with evidence from earlier chapters only.'}</p>
						{savedScanReady && <div className="reuse-hint"><span>These findings are already stored for this saved draft. Check draft reuses them at no provider cost.</span><button className="text-button" title="Send this draft to your provider again" disabled={findingsTargetChapterId !== activeId || !story.external_analysis_enabled || !earlierChaptersReady || activeChapter.index_status !== 'indexed' || checking || checkRetryCountdown > 0} onClick={() => void runCheck(false, true)}>Run again</button></div>}
						{visibleFindings.length ? visibleFindings.map((finding) => <article className={'finding-card status-' + finding.review_status} key={finding.id}><div className="finding-card-top"><span>LINE {finding.draft_line} · {finding.review_status.toUpperCase()}</span><span>{finding.confidence}% confidence</span></div><p className="finding-explanation">{finding.explanation}</p><div className="evidence-pair"><div className="draft-evidence"><small>THIS DRAFT · LINE {finding.draft_line}</small><button onClick={() => void openFindingLine(finding)}>“{finding.draft_quote}”</button></div><div className="earlier-evidence"><small>EARLIER · CHAPTER {finding.earlier_chapter_number} · {finding.earlier_chapter_title}</small><blockquote>“{finding.earlier_quote}”</blockquote></div></div><div className="finding-review-actions">{finding.review_status !== 'resolved' && <button onClick={() => void reviewFinding(finding, 'resolved')}>Resolve</button>}{finding.review_status !== 'open' && <button onClick={() => void reviewFinding(finding, 'open')}>Reopen</button>}{finding.review_status !== 'dismissed' && <button onClick={() => void reviewFinding(finding, 'dismissed')}>Dismiss</button>}</div>{finding.review_status === 'open' && <button className="intentional-button" onClick={() => void markIntentional(finding)}>Mark as intentional</button>}</article>) : <div className="pane-empty">{currentFindings.length ? 'No findings match this filter.' : findingsChapterId === findingsTargetChapterId ? 'No conflicts to review. Run a draft check when you’re ready.' : 'Loading saved findings…'}</div>}
					</section>}
				</div>
				<div className="pane-bottom-note">Suggestions are drafts for your approval. Nothing becomes canon without you.</div>
			</aside>}
			{capture && activeChapter && (
				<CaptureDialog
					storyId={storyId}
					story={story}
					chapterId={activeChapter.id}
					chapterNumber={activeChapter.chapter_number}
					selection={capture}
					onClose={() => setCapture(null)}
					onDone={() => { setCapture(null); setSelection(null); void refreshBible(); }}
				/>
			)}
			{recovered && <div className="studio-notice" role="status">Recovered unsaved changes from this browser.<button aria-label="Dismiss message" onClick={() => setRecovered(false)}>×</button></div>}
			<ConflictDialog
				open={conflict !== null}
				localTitle={conflict?.localTitle ?? ''}
				localContent={conflict?.localContent ?? ''}
				serverTitle={conflict?.serverTitle ?? ''}
				serverContent={conflict?.serverContent ?? ''}
				serverRevision={conflict?.serverRevision ?? 0}
				onKeepMine={() => void keepMyVersion()}
				onReloadServer={() => void reloadSavedVersion()}
				onCopyChanges={copyChangesForMerge}
			/>
			{historyOpen && (
				<ChapterHistoryDialog
					canCheckpoint={Boolean(activeChapter)}
					history={chapterHistory}
					loading={historyLoading}
					diff={historyDiff}
					onClose={() => setHistoryOpen(false)}
					onSaveCheckpoint={() => void saveCheckpoint()}
					onCompare={(first, second) => void compareVersions(first, second)}
					onRestore={(revision) => void restoreChapterHistory(revision)}
					onHideDiff={() => setHistoryDiff(null)}
				/>
			)}
			{exportOpen && story && <ExportPanel storyId={storyId} title={story.title} onClose={() => setExportOpen(false)} onPrepare={prepareExport} />}
		</main>
	);
}
