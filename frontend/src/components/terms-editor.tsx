"use client";

import { useId, useState } from "react";
import { Badge, Button } from "@/components/ui";
import type { TermSuggestion } from "@/lib/api";

const KIND: Record<TermSuggestion["kind"], string> = {
  short: "Short name people search for",
  misspelling: "Looks like a misspelling of the brand",
  word: "Common first word of non-brand searches — add it only if it's a sub-brand or product",
};

/**
 * Inline chips + "Edit" → comma-separated input. Used for brand terms and competitor terms.
 * `onSave(null)` means "reset to the suggestion" (only offered when `suggested` is given).
 */
export function TermsEditor({
  label,
  hint,
  placeholder,
  terms,
  isDefault = false,
  suggested,
  loadSuggestions,
  onSave,
}: {
  label: string;
  hint: string;
  placeholder: string;
  terms: string[];
  isDefault?: boolean;
  suggested?: string[];
  /** Searches that may belong in the list, shown as "+ term" chips while editing. */
  loadSuggestions?: () => Promise<TermSuggestion[]>;
  onSave: (terms: string[] | null) => Promise<void>;
}) {
  const inputId = useId();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ideas, setIdeas] = useState<TermSuggestion[] | null>(null);

  const draftTerms = draft
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const inDraft = new Set(draftTerms.map((t) => t.toLowerCase()));

  const startEditing = () => {
    setDraft(terms.join(", "));
    setEditing(true);
    if (loadSuggestions && !ideas) loadSuggestions().then(setIdeas, () => setIdeas([]));
  };

  const save = async (value: string[] | null) => {
    setSaving(true);
    try {
      await onSave(value);
      setEditing(false);
      setIdeas(null); // judged against the old terms
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
    setSaving(false);
  };

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
        <span className="text-xs text-muted">{label}:</span>
        {terms.length ? terms.map((t) => <Badge key={t}>{t}</Badge>) : <span className="text-xs">none</span>}
        {isDefault && <span className="text-xs text-muted">(suggested)</span>}
        <Button
          variant="secondary"
          className="ml-1"
          onClick={startEditing}
        >
          {terms.length ? "Edit" : "Add"}
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full space-y-2 sm:max-w-md">
      <label className="block text-xs text-muted" htmlFor={inputId}>
        {hint}
      </label>
      <input
        id={inputId}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        className="w-full rounded-md border border-border bg-surface px-3 py-1.5 text-sm"
        placeholder={placeholder}
        autoFocus
      />
      {error && <p className="text-xs text-negative">{error}</p>}
      {loadSuggestions && (
        <div className="space-y-1.5">
          <p className="text-xs text-muted">
            {ideas === null
              ? "Looking for searches that may be your brand…"
              : ideas.length
                ? "Searches not counted as brand yet (clicks, last 90 days) — click to add the ones that are your brand, sub-brands or products:"
                : "No other searches look like the brand."}
          </p>
          {!!ideas?.length && (
            <div className="flex flex-wrap gap-1.5">
              {ideas
                .filter((s) => !inDraft.has(s.term.toLowerCase()))
                .map((s) => (
                  <button
                    key={s.term}
                    type="button"
                    title={`${KIND[s.kind]} · e.g. “${s.example}”`}
                    onClick={() => setDraft([...draftTerms, s.term].join(", "))}
                    className={`rounded-full border px-2 py-0.5 text-xs hover:border-accent hover:text-accent ${
                      s.kind === "word" ? "border-border text-muted" : "border-accent/40 bg-accent-soft"
                    }`}
                  >
                    + {s.term} <span className="tabular-nums text-muted">{s.clicks.toLocaleString()}</span>
                  </button>
                ))}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button disabled={saving} onClick={() => save(draftTerms)}>
          Save
        </Button>
        <Button variant="secondary" disabled={saving} onClick={() => setEditing(false)}>
          Cancel
        </Button>
        {suggested && !isDefault && (
          <Button variant="secondary" disabled={saving} onClick={() => save(null)}>
            Reset to suggestion ({suggested.join(", ") || "none"})
          </Button>
        )}
      </div>
    </div>
  );
}
