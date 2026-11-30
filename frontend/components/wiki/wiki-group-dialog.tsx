"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";

import type { WikiFieldGroup } from "@/lib/api";

function slugKey(value: string): string {
	const slug = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 32);
	if (!slug) return "section";
	return /^[a-z]/.test(slug) ? slug : `section_${slug}`.slice(0, 32);
}

function uniqueKey(base: string, used: string[]): string {
	if (!used.includes(base)) return base;
	for (let index = 2; index < 100; index += 1) {
		const candidate = `${base.slice(0, 29)}_${index}`;
		if (!used.includes(candidate)) return candidate;
	}
	return `${base.slice(0, 27)}_new`;
}

/** A named headline on an entry page. Fields live under it. */
export function WikiGroupDialog({
	group,
	existingKeys,
	onSave,
	onClose,
}: {
	group?: WikiFieldGroup;
	existingKeys: string[];
	onSave: (group: WikiFieldGroup) => Promise<void>;
	onClose: () => void;
}) {
	const [label, setLabel] = useState(group?.label ?? "");
	const [hint, setHint] = useState(group?.hint ?? "");
	const [key, setKey] = useState(() => group?.key ?? uniqueKey("section", existingKeys));
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	function changeLabel(value: string) {
		setLabel(value);
		if (!group) setKey(uniqueKey(slugKey(value), existingKeys));
	}

	async function submit() {
		const cleanLabel = label.trim();
		if (!cleanLabel) {
			setError("Give the section a name.");
			return;
		}
		setSaving(true);
		setError("");
		try {
			await onSave({ key, label: cleanLabel, hint: hint.trim(), fields: group?.fields ?? [] });
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "That section could not be saved.");
			setSaving(false);
		}
	}

	return (
		<Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
			<Dialog.Portal>
				<Dialog.Overlay className="dialog-overlay" />
				<Dialog.Content className="dialog-card wiki-field-dialog" aria-describedby="wiki-group-hint">
					<Dialog.Title className="dialog-title">{group ? "Rename section" : "Add a section"}</Dialog.Title>
					<Dialog.Description id="wiki-group-hint" className="dialog-hint">
						A section is a headline on this page, such as Personal description or Professional status. Add any fields under it; there is no fixed list.
					</Dialog.Description>
					<label className="wiki-format-description">
						<span>Section name</span>
						<input autoFocus value={label} maxLength={80} placeholder="Personal description" onChange={(event) => changeLabel(event.target.value)} />
					</label>
					<label className="wiki-format-description">
						<span>Hint <small>optional</small></span>
						<input value={hint} maxLength={160} placeholder="A short note for the AI" onChange={(event) => setHint(event.target.value)} />
					</label>
					{error && <p className="form-error" role="alert">{error}</p>}
					<div className="dialog-actions">
						<Dialog.Close asChild>
							<button type="button" className="quiet-button">Cancel</button>
						</Dialog.Close>
						<button type="button" className="button button-primary" onClick={() => void submit()} disabled={saving}>
							{saving ? "Saving…" : group ? "Save section" : "Add section"}
						</button>
					</div>
				</Dialog.Content>
			</Dialog.Portal>
		</Dialog.Root>
	);
}