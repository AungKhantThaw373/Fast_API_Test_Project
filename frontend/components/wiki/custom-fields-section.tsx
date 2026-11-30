"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useConfirm } from "@/components/confirm-dialog";
import { ProvenanceChip } from "@/components/wiki/provenance-chip";
import { api, type EntityFact, type WikiFieldDefinition, type WikiFieldGroup } from "@/lib/api";

function valueOf(fact: EntityFact): string {
	if (fact.value_number !== null) return String(fact.value_number);
	if (fact.value_date !== null) return fact.value_date;
	return fact.value_text ?? "";
}

function valuesFor(facts: EntityFact[], key: string): EntityFact[] {
	return facts
		.filter((fact) => fact.predicate === key && fact.status !== "rejected" && fact.status !== "superseded")
		.sort((a, b) => {
			if (a.status === "accepted" && b.status !== "accepted") return -1;
			if (b.status === "accepted" && a.status !== "accepted") return 1;
			return a.created_at.localeCompare(b.created_at);
		});
}

/** Writer-defined sections and the fields under them. Each value is a fact,
 * so a field keeps the same provenance and review rules as any other fact. */
export function CustomFieldsSection({
	storyId,
	entityId,
	groups,
	facts,
	chapters,
	onChanged,
	layoutEditing = false,
	revealId,
	onAddGroup,
	onEditGroup,
	onRemoveGroup,
	onAddField,
	onEditField,
	onRemoveField,
}: {
	storyId: string;
	entityId: string;
	groups: WikiFieldGroup[];
	facts: EntityFact[];
	chapters: { id: string; chapter_number: number }[];
	onChanged: () => Promise<void> | void;
	layoutEditing?: boolean;
	revealId?: string | null;
	onAddGroup?: () => void;
	onEditGroup?: (group: WikiFieldGroup) => void;
	onRemoveGroup?: (group: WikiFieldGroup) => void;
	onAddField?: (group: WikiFieldGroup) => void;
	onEditField?: (group: WikiFieldGroup, field: WikiFieldDefinition) => void;
	onRemoveField?: (group: WikiFieldGroup, field: WikiFieldDefinition) => void;
}) {
	const confirm = useConfirm();
	const [editing, setEditing] = useState<{ fieldKey: string; factId?: string } | null>(null);
	const [draft, setDraft] = useState("");
	const [saving, setSaving] = useState<string | null>(null);
	const visibleGroups = groups.filter((group) =>
		layoutEditing || group.fields.some((field) => valuesFor(facts, field.key).length > 0),
	);

	useEffect(() => {
		if (!revealId) return;
		const target = document.getElementById(revealId);
		if (!target) return;
		target.scrollIntoView({ behavior: "smooth", block: "center" });
		target.classList.add("is-revealed");
		const timer = window.setTimeout(() => target.classList.remove("is-revealed"), 2400);
		return () => {
			window.clearTimeout(timer);
			target.classList.remove("is-revealed");
		};
	}, [revealId, groups.length, facts.length]);

	if (visibleGroups.length === 0 && !layoutEditing) return null;

	function start(fieldKey: string, fact?: EntityFact) {
		setEditing({ fieldKey, factId: fact?.id });
		setDraft(fact ? valueOf(fact) : "");
	}

	async function save(fieldKey: string, fact?: EntityFact) {
		const value = draft.trim();
		if (!value) {
			toast.error("Add a value first.");
			return;
		}
		const duplicate = valuesFor(facts, fieldKey).some(
			(item) => item.id !== fact?.id && valueOf(item).trim().toLowerCase() === value.toLowerCase(),
		);
		if (duplicate) {
			toast.error("That value is already listed here.");
			return;
		}
		setSaving(fieldKey);
		try {
			if (fact) {
				await api.updateFact(fact.id, {
					value_text: value,
					value_number: null,
					value_date: null,
					value_type: "text",
				});
				if (fact.status !== "accepted") await api.acceptFact(fact.id);
			} else {
				await api.createFact(entityId, {
					predicate: fieldKey,
					value_text: value,
					value_type: "text",
					status: "accepted",
					confidence: 100,
					context: { source: "manual_wiki_field" },
				});
			}
			setEditing(null);
			setDraft("");
			await onChanged();
			toast.success("Value saved.");
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : "That value could not be saved.");
		} finally {
			setSaving(null);
		}
	}

	async function remove(fieldKey: string, fact: EntityFact) {
		const ok = await confirm({
			title: "Remove this value?",
			description: "The value and its provenance are removed. Other values in this field stay.",
			confirmLabel: "Remove value",
			destructive: true,
		});
		if (!ok) return;
		setSaving(fieldKey);
		try {
			await api.deleteFact(fact.id);
			await onChanged();
			toast.success("Value removed.");
		} catch (cause) {
			toast.error(cause instanceof Error ? cause.message : "That value could not be removed.");
		} finally {
			setSaving(null);
		}
	}

	function editor(field: WikiFieldDefinition, fact?: EntityFact) {
		return (
			<div className="wiki-field-editor">
				<input
					autoFocus
					value={draft}
					placeholder={fact ? "Value" : "Add another value"}
					onChange={(event) => setDraft(event.target.value)}
					onKeyDown={(event) => {
						if (event.key === "Enter") void save(field.key, fact);
						if (event.key === "Escape") setEditing(null);
					}}
					aria-label={field.label}
				/>
				<button type="button" className="button button-primary" disabled={saving === field.key} onClick={() => void save(field.key, fact)}>
					{saving === field.key ? "Saving…" : "Save"}
				</button>
				<button type="button" className="text-button subtle" onClick={() => setEditing(null)}>Cancel</button>
			</div>
		);
	}

	return (
		<>
			{visibleGroups.map((group) => {
				const visibleFields = layoutEditing
					? group.fields
					: group.fields.filter((field) => valuesFor(facts, field.key).length > 0);
				return (
					<section
						className="wiki-field-group"
						id={`wiki-group-${group.key}`}
						key={group.key}
						aria-labelledby={`wiki-group-heading-${group.key}`}
					>
						<header className="wiki-section-head wiki-field-group-head">
							<h2 id={`wiki-group-heading-${group.key}`} title={group.hint || undefined}>{group.label}</h2>
							<div className="wiki-section-actions">
								{layoutEditing && onAddField && (
									<button type="button" className="text-button" onClick={() => onAddField(group)}>Add field</button>
								)}
								{layoutEditing && (
									<>
										<button type="button" className="text-button subtle" onClick={() => onEditGroup?.(group)}>Rename section</button>
										<button type="button" className="text-button subtle" onClick={() => onRemoveGroup?.(group)}>Remove section</button>
									</>
								)}
							</div>
						</header>
						{visibleFields.length === 0 ? (
							<p className="wiki-quiet wiki-field-empty">No fields in this section yet. Use Add field to make one.</p>
						) : (
							<dl className="wiki-field-table">
								{visibleFields.map((field) => {
									const values = valuesFor(facts, field.key);
									const isEditing = editing?.fieldKey === field.key;
									return (
										<div id={`wiki-field-${field.key}`} className="wiki-field-row" key={field.key}>
											<dt title={field.hint || undefined}>
												<span className="wiki-field-label">{field.label}</span>
												{layoutEditing && (
													<span className="wiki-field-tools">
														<button type="button" className="text-button subtle" onClick={() => onEditField?.(group, field)}>Rename</button>
														<button type="button" className="text-button subtle" onClick={() => onRemoveField?.(group, field)}>Remove</button>
													</span>
												)}
											</dt>
											<dd>
												<div className="wiki-field-values">
													{values.map((fact) => {
														const chapter = fact.chapter_id ? chapters.find((item) => item.id === fact.chapter_id) : undefined;
														if (isEditing && editing?.factId === fact.id) return <div key={fact.id}>{editor(field, fact)}</div>;
														return (
															<div className="wiki-field-value" key={fact.id}>
																<span className="wiki-field-value-text">{valueOf(fact) || "—"}</span>
																<ProvenanceChip
																	storyId={storyId}
																	chapterId={fact.chapter_id}
																	chapterNumber={chapter?.chapter_number ?? null}
																	line={fact.line_start}
																	quote={fact.quote}
																/>
																{fact.status !== "accepted" && <span className={`wiki-status-chip status-${fact.status}`}>{fact.status}</span>}
																<button type="button" className="text-button" onClick={() => start(field.key, fact)}>Edit</button>
																<button type="button" className="text-button subtle" disabled={saving === field.key} onClick={() => void remove(field.key, fact)}>
																	Remove
																</button>
															</div>
														);
													})}
													{values.length === 0 && !isEditing && <span className="wiki-quiet">Not set</span>}
													{isEditing && !editing?.factId && editor(field)}
												</div>
												{!isEditing && (
													<button type="button" className="text-button wiki-field-add-value" onClick={() => start(field.key)}>
														{values.length ? "Add value" : "Add"}
													</button>
												)}
											</dd>
										</div>
									);
								})}
							</dl>
						)}
					</section>
				);
			})}
			{layoutEditing && onAddGroup && (
				<div className="wiki-field-add-group">
					<button type="button" className="text-button" onClick={onAddGroup}>+ Add a section</button>
					<span className="wiki-quiet">A section is a headline. Fields go underneath.</span>
				</div>
			)}
			{visibleGroups.length === 0 && layoutEditing && (
				<p className="wiki-quiet wiki-field-empty">No sections yet. Start with a heading such as Personal description.</p>
			)}
		</>
	);
}