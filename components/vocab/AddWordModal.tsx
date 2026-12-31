"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  DrillFormat,
  MeaningClarity,
  SenseRegister,
  VocabKind,
  VocabOverview,
  VocabWord,
} from "@/lib/vocab/types";

interface DraftSense {
  partOfSpeech: string;
  label: string;
  definition: string;
  registerTag: SenseRegister;
  enabled: boolean;
}

interface AddWordModalProps {
  isOpen: boolean;
  initialMode?: "single" | "bulk";
  geminiConfigured: boolean;
  onClose: () => void;
  onWordsAdded: (overview: VocabOverview) => Promise<void>;
  onDrillNewWord: (wordId: number, format?: DrillFormat) => Promise<void>;
}

function guessKind(raw: string): VocabKind {
  const trimmed = raw.trim();
  if (
    trimmed.startsWith('"') ||
    trimmed.startsWith("“") ||
    trimmed.includes("→") ||
    trimmed.split(/\s+/).filter(Boolean).length >= 2
  ) {
    return "idiom";
  }
  return "word";
}

export function AddWordModal({
  isOpen,
  initialMode = "single",
  geminiConfigured,
  onClose,
  onWordsAdded,
  onDrillNewWord,
}: AddWordModalProps) {
  const [mode, setMode] = useState<"single" | "bulk">(initialMode);
  const [term, setTerm] = useState("");
  const [kindOverride, setKindOverride] = useState<VocabKind | null>(null);
  const [notes, setNotes] = useState("");
  const [draftSenses, setDraftSenses] = useState<DraftSense[]>([]);
  const [clarityWarning, setClarityWarning] = useState<{
    clarity: MeaningClarity;
    reason: string;
  } | null>(null);
  const [userEditedNote, setUserEditedNote] = useState(false);
  const [bulkText, setBulkText] = useState("");
  const [isDefining, setIsDefining] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recentlyAdded, setRecentlyAdded] = useState<VocabWord[]>([]);
  const [duplicateTerms, setDuplicateTerms] = useState<string[]>([]);
  const singleInputRef = useRef<HTMLInputElement | null>(null);
  const bulkInputRef = useRef<HTMLTextAreaElement | null>(null);

  const effectiveKind: VocabKind = kindOverride ?? guessKind(term);

  const bulkPreviewLines = useMemo(() => {
    return bulkText
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•\d.)\s]+/, "").trim().toLowerCase())
      .filter(Boolean);
  }, [bulkText]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      if (mode === "single") singleInputRef.current?.focus();
      else bulkInputRef.current?.focus();
    }, 30);
    return () => clearTimeout(timer);
  }, [isOpen, mode]);

  if (!isOpen) return null;

  const handleAutoDefine = async () => {
    const cleaned = term.trim().toLowerCase();
    if (!cleaned || isDefining) return;
    setIsDefining(true);
    setError(null);
    try {
      const res = await fetch("/api/vocab/words/define", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ term: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not auto-define term.");
        return;
      }
      const posPrefix = data.partOfSpeech ? `(${data.partOfSpeech}) ` : "";
      setNotes(`${posPrefix}${data.definition}`);
      setUserEditedNote(false);
      if (data.suggestedKind === "idiom" || data.suggestedKind === "word") {
        setKindOverride(data.suggestedKind);
      }
      if (
        data.meaningClarity === "ambiguous" ||
        data.meaningClarity === "inscrutable"
      ) {
        setClarityWarning({
          clarity: data.meaningClarity,
          reason:
            data.clarityReason ||
            "This phrase's meaning is ambiguous without context — add your intended meaning in the note below.",
        });
      } else {
        setClarityWarning(null);
      }
      if (Array.isArray(data.senses) && data.senses.length > 0) {
        setDraftSenses(
          data.senses.map(
            (s: {
              partOfSpeech: string;
              label: string;
              definition: string;
              registerTag: SenseRegister;
            }) => ({
              ...s,
              enabled: true,
            })
          )
        );
      } else {
        setDraftSenses([]);
      }
    } catch {
      setError("Network error while looking up definition.");
    } finally {
      setIsDefining(false);
    }
  };

  const handleSubmitSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = term.trim().toLowerCase();
    if (!cleaned || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    setDuplicateTerms([]);
    try {
      const res = await fetch("/api/vocab/words", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: cleaned,
          kind: effectiveKind,
          notes: notes.trim(),
          meaningClarity:
            clarityWarning && !userEditedNote
              ? clarityWarning.clarity
              : clarityWarning
                ? "clear"
                : undefined,
          clarityReason:
            clarityWarning && !userEditedNote ? clarityWarning.reason : "",
          senses:
            draftSenses.length > 0
              ? draftSenses.map((s) => ({
                  partOfSpeech: s.partOfSpeech,
                  label: s.label,
                  definition: s.definition,
                  registerTag: s.registerTag,
                  enabled: s.enabled,
                }))
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to add entry.");
        return;
      }
      if (data.created) {
        setRecentlyAdded((prev) => [data.word as VocabWord, ...prev]);
        setTerm("");
        setNotes("");
        setDraftSenses([]);
        setClarityWarning(null);
        setUserEditedNote(false);
        setKindOverride(null);
        if (data.overview) {
          await onWordsAdded(data.overview as VocabOverview);
        }
        singleInputRef.current?.focus();
      } else {
        setDuplicateTerms([data.word.term]);
      }
    } catch {
      setError("Network error adding entry.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitBulk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bulkPreviewLines.length === 0 || isSubmitting) return;
    setIsSubmitting(true);
    setError(null);
    setDuplicateTerms([]);
    try {
      const res = await fetch("/api/vocab/words", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bulkText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Bulk add failed.");
        return;
      }
      const addedList = (data.added ?? []) as VocabWord[];
      const dupes = (data.duplicates ?? []) as string[];
      if (addedList.length > 0) {
        setRecentlyAdded((prev) => [...addedList, ...prev]);
        setBulkText("");
      }
      setDuplicateTerms(dupes);
      if (data.overview) {
        await onWordsAdded(data.overview as VocabOverview);
      }
    } catch {
      setError("Network error during bulk add.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add vocabulary words and phrases"
    >
      <div
        className="fui-zone relative w-full max-w-xl border border-[#3cc9e8]/45 bg-[#080d12] p-5 shadow-[0_0_45px_rgba(0,0,0,0.9)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#3cc9e8]/20 pb-3">
          <div>
            <div className="font-mono text-[10px] tracking-[0.2em] text-[#3cc9e8]">
              LEXICON INTAKE // LOWERCASE NORMALIZED
            </div>
            <h2 className="chroma-white mt-1 font-sans text-lg font-medium tracking-[0.06em]">
              ADD WORDS &amp; PHRASES
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="border border-[#3cc9e8]/30 px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] text-[#8ba5ad] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
          >
            ESC ✕
          </button>
        </div>

        {/* Single vs Bulk Tabs */}
        <div className="mt-3 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode("single");
              setError(null);
            }}
            className={`border px-3 py-1 font-mono text-[10px] tracking-[0.14em] transition-colors ${
              mode === "single"
                ? "border-[#3cc9e8] bg-[#3cc9e8]/18 text-[#ddf4f9]"
                : "border-[#3cc9e8]/20 text-[#6d848c] hover:border-[#3cc9e8]/50 hover:text-[#c8dce2]"
            }`}
          >
            SINGLE ENTRY
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("bulk");
              setError(null);
            }}
            className={`border px-3 py-1 font-mono text-[10px] tracking-[0.14em] transition-colors ${
              mode === "bulk"
                ? "border-[#3cc9e8] bg-[#3cc9e8]/18 text-[#ddf4f9]"
                : "border-[#3cc9e8]/20 text-[#6d848c] hover:border-[#3cc9e8]/50 hover:text-[#c8dce2]"
            }`}
          >
            BULK PASTE (MULTI-LINE)
          </button>
        </div>

        {/* Form Body */}
        {mode === "single" ? (
          <form onSubmit={handleSubmitSingle} className="mt-4 space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between font-mono text-[9px] tracking-[0.16em] text-[#789198]">
                <span>WORD OR PHRASE</span>
                <span>SAVED AS: {term.trim() ? term.trim().toLowerCase() : "—"}</span>
              </div>
              <input
                ref={singleInputRef}
                type="text"
                value={term}
                onChange={(e) => {
                  setTerm(e.target.value);
                  setDraftSenses([]);
                  setClarityWarning(null);
                  setUserEditedNote(false);
                  if (!e.target.value.trim()) setKindOverride(null);
                }}
                placeholder='e.g. perspicacious  or  "strong opinions, loosely held"'
                className="w-full border border-[#3cc9e8]/35 bg-[#05080b] px-3 py-2.5 font-sans text-sm text-[#e8f6fa] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
              />
            </div>

            {/* Kind Selector + Auto-Define */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-mono text-[10px]">
                <span className="mr-1 text-[9px] tracking-[0.14em] text-[#6d848c]">
                  TYPE:
                </span>
                <button
                  type="button"
                  onClick={() => setKindOverride("word")}
                  className={`border px-2.5 py-1 tracking-[0.12em] ${
                    effectiveKind === "word"
                      ? "border-[#3cc9e8] bg-[#3cc9e8]/18 text-[#ddf4f9]"
                      : "border-[#3cc9e8]/20 text-[#6d848c] hover:text-[#c8dce2]"
                  }`}
                >
                  WORD
                </button>
                <button
                  type="button"
                  onClick={() => setKindOverride("idiom")}
                  className={`border px-2.5 py-1 tracking-[0.12em] ${
                    effectiveKind === "idiom"
                      ? "border-[#3cc9e8] bg-[#3cc9e8]/18 text-[#ddf4f9]"
                      : "border-[#3cc9e8]/20 text-[#6d848c] hover:text-[#c8dce2]"
                  }`}
                >
                  PHRASE / IDIOM
                </button>
              </div>

              {geminiConfigured && (
                <button
                  type="button"
                  disabled={!term.trim() || isDefining}
                  onClick={() => void handleAutoDefine()}
                  className="border border-[#3cc9e8]/45 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-[#3cc9e8] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-35"
                >
                  {isDefining ? "LOOKING UP..." : "AUTO-DEFINE NOTE"}
                </button>
              )}
            </div>

            {clarityWarning && (
              <div className="border border-[#ed6748]/65 bg-[#1b0e0d]/90 px-3 py-2.5">
                <div className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ff9379]">
                  {clarityWarning.clarity === "inscrutable"
                    ? "INSCRUTABLE MEANING FLAGGED"
                    : "AMBIGUOUS MEANING FLAGGED"}
                </div>
                <p className="mt-1 text-xs leading-snug text-[#f2b3a4]">
                  {clarityWarning.reason}
                </p>
                <p className="mt-1 font-mono text-[10px] text-[#b48980]">
                  Edit the note below with what this phrase means to you to
                  resolve this flag, or add it now and clarify later in Lexicon.
                </p>
              </div>
            )}

            <div>
              <label className="mb-1 block font-mono text-[9px] tracking-[0.16em] text-[#789198]">
                OPTIONAL CONTEXT / DEFINITION NOTE (USED BY GEMINI WHEN CRAFTING DRILLS)
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => {
                  setNotes(e.target.value);
                  setUserEditedNote(true);
                }}
                placeholder="Optional nuance, source quote, or definition..."
                className="w-full border border-[#3cc9e8]/22 bg-[#05080b] px-3 py-2 font-mono text-xs text-[#c8dce2] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
              />
            </div>

            {draftSenses.length >= 2 && (
              <div className="border border-[#3cc9e8]/30 bg-[#060d13] p-3">
                <div className="mb-2 flex items-center justify-between font-mono text-[9px] tracking-[0.16em] text-[#3cc9e8]">
                  <span>
                    DETECTED {draftSenses.length} DISTINCT MEANINGS — SELECT
                    WHICH TO DRILL
                  </span>
                  <span className="text-[#789198]">
                    {draftSenses.filter((s) => s.enabled).length}/
                    {draftSenses.length} ENABLED
                  </span>
                </div>
                <div className="space-y-1.5">
                  {draftSenses.map((s, idx) => (
                    <label
                      key={`${s.partOfSpeech}-${idx}`}
                      className="flex cursor-pointer items-start gap-2 border border-[#3cc9e8]/15 bg-[#05080b] px-2.5 py-1.5"
                    >
                      <input
                        type="checkbox"
                        checked={s.enabled}
                        onChange={() =>
                          setDraftSenses((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, enabled: !item.enabled }
                                : item
                            )
                          )
                        }
                        className="mt-1 accent-[#3cc9e8]"
                      />
                      <div className="min-w-0 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono text-[9px] italic text-[#789198]">
                            {s.partOfSpeech}
                          </span>
                          <span className="font-medium text-[#e8f6fa]">
                            {s.label}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#9eb5bc]">
                          {s.definition}
                        </p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={!term.trim() || isSubmitting}
                className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/20 px-5 py-2 font-mono text-xs font-semibold tracking-[0.16em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-40"
              >
                {isSubmitting ? "ADDING..." : "+ ADD TO LEXICON"}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleSubmitBulk} className="mt-4 space-y-3">
            <div>
              <div className="mb-1 flex items-center justify-between font-mono text-[9px] tracking-[0.16em] text-[#789198]">
                <span>ONE WORD OR PHRASE PER LINE (OPTIONAL: &ldquo;term :: note&rdquo;)</span>
                <span className="text-[#3cc9e8]">
                  {bulkPreviewLines.length} READY
                </span>
              </div>
              <textarea
                ref={bulkInputRef}
                rows={6}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`perspicacious\ninchoate\n"strong opinions, loosely held"\nrecondite :: little known; abstruse`}
                className="w-full border border-[#3cc9e8]/35 bg-[#05080b] p-3 font-mono text-xs leading-relaxed text-[#e8f6fa] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-[10px] text-[#6d848c]">
                Auto-lowercased · duplicates skipped · phrases auto-tagged
              </span>
              <button
                type="submit"
                disabled={bulkPreviewLines.length === 0 || isSubmitting}
                className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/20 px-5 py-2 font-mono text-xs font-semibold tracking-[0.16em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-40"
              >
                {isSubmitting
                  ? "IMPORTING..."
                  : `+ ADD ${bulkPreviewLines.length || ""} ENTRIES`}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="mt-3 border border-[#ed6748]/60 bg-[#ed6748]/12 px-3 py-2 font-mono text-xs text-[#ff9d86]">
            {error}
          </div>
        )}

        {duplicateTerms.length > 0 && (
          <div className="mt-3 border border-[#789198]/40 bg-[#0b1116] px-3 py-2 font-mono text-[11px] text-[#9eb5bc]">
            Already in lexicon ({duplicateTerms.length}):{" "}
            {duplicateTerms.slice(0, 6).join(", ")}
            {duplicateTerms.length > 6 ? "..." : ""}
          </div>
        )}

        {/* Recently Added Confirmation Chips with 1-click Drill */}
        {recentlyAdded.length > 0 && (
          <div className="mt-4 border-t border-[#3cc9e8]/18 pt-3">
            <div className="mb-2 flex items-center justify-between font-mono text-[9px] tracking-[0.18em] text-[#7fa4b0]">
              <span>ADDED THIS SESSION ({recentlyAdded.length})</span>
              <span>READY FOR DISCOVERY &amp; TARGETED DRILLS</span>
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {recentlyAdded.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 border border-[#3cc9e8]/25 bg-[#071117] px-3 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-sans text-sm text-[#e8f6fa]">
                        {w.term}
                      </span>
                      <span className="border border-[#3cc9e8]/25 px-1.5 py-0.5 font-mono text-[8px] text-[#7ea3ae]">
                        {w.kind === "idiom" ? "PHRASE" : "WORD"}
                      </span>
                      {w.meaningClarity !== "clear" && (
                        <span
                          title={w.clarityReason}
                          className="border border-[#ed6748]/65 bg-[#ed6748]/16 px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[#ff9379]"
                        >
                          {w.meaningClarity === "inscrutable"
                            ? "INSCRUTABLE"
                            : "AMBIGUOUS"}
                        </span>
                      )}
                    </div>
                    {w.notes && (
                      <p className="truncate font-mono text-[10px] text-[#789198]">
                        {w.notes}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        void onDrillNewWord(w.id, "mixed");
                      }}
                      className="border border-[#3cc9e8]/55 px-2 py-0.5 font-mono text-[9px] tracking-[0.12em] text-[#3cc9e8] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                    >
                      DRILL NOW
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
