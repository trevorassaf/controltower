"use client";

import { useMemo, useState } from "react";
import type {
  DrillFormat,
  SenseRegister,
  VocabKind,
  VocabOverview,
  VocabWord,
  WordSense,
} from "@/lib/vocab/types";

interface LexiconManagerProps {
  overview: VocabOverview;
  words: VocabWord[];
  initialOnlyNeedsClarity?: boolean;
  onRefreshAll: () => Promise<void>;
  onOpenBulkAdd?: () => void;
  onDrillSense?: (
    wordId: number,
    senseId: number,
    format?: DrillFormat
  ) => Promise<void>;
  onSyncDrive: (direction: "pull" | "push" | "both") => Promise<void>;
  onDisconnectDrive: () => Promise<void>;
  isSyncing: boolean;
  syncMessage: string | null;
  syncError: string | null;
}

export function LexiconManager({
  overview,
  words,
  initialOnlyNeedsClarity = false,
  onRefreshAll,
  onOpenBulkAdd,
  onDrillSense,
  onSyncDrive,
  onDisconnectDrive,
  isSyncing,
  syncMessage,
  syncError,
}: LexiconManagerProps) {
  const [newTerm, setNewTerm] = useState("");
  const [newKind, setNewKind] = useState<VocabKind>("word");
  const [newNotes, setNewNotes] = useState("");
  const [isAdding, setIsAdding] = useState(false);
  const [addFeedback, setAddFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [onlyMultiSense, setOnlyMultiSense] = useState(false);
  const [onlyNeedsClarity, setOnlyNeedsClarity] = useState(
    initialOnlyNeedsClarity
  );
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTerm, setEditTerm] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editKind, setEditKind] = useState<VocabKind>("word");
  const [expandedSenseWordId, setExpandedSenseWordId] = useState<number | null>(
    null
  );
  const [editingSenseId, setEditingSenseId] = useState<number | null>(null);
  const [editSensePos, setEditSensePos] = useState("");
  const [editSenseLabel, setEditSenseLabel] = useState("");
  const [editSenseDef, setEditSenseDef] = useState("");
  const [editSenseReg, setEditSenseReg] = useState<SenseRegister>("primary");
  const [isSavingSense, setIsSavingSense] = useState(false);
  const [newSensePos, setNewSensePos] = useState("");
  const [newSenseLabel, setNewSenseLabel] = useState("");
  const [newSenseDef, setNewSenseDef] = useState("");
  const [newSenseReg, setNewSenseReg] = useState<SenseRegister>("secondary");
  const [senseError, setSenseError] = useState<string | null>(null);
  const [isScanningSenses, setIsScanningSenses] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [detectingWordId, setDetectingWordId] = useState<number | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = words.filter((w) => {
      if (onlyMultiSense && w.enabledSenseCount < 2) return false;
      if (onlyNeedsClarity && w.meaningClarity === "clear") return false;
      if (!q) return true;
      return (
        w.term.toLowerCase().includes(q) ||
        w.notes.toLowerCase().includes(q) ||
        w.clarityReason.toLowerCase().includes(q) ||
        w.senses.some(
          (s) =>
            s.label.toLowerCase().includes(q) ||
            s.definition.toLowerCase().includes(q)
        )
      );
    });
    return [...list].sort((a, b) => {
      if (onlyNeedsClarity && a.meaningClarity !== b.meaningClarity) {
        return a.meaningClarity === "inscrutable" ? -1 : 1;
      }
      return b.id - a.id;
    });
  }, [onlyMultiSense, onlyNeedsClarity, search, words]);

  const handleScanLexiconSenses = async (onlyUnscanned: boolean) => {
    if (isScanningSenses) return;
    setIsScanningSenses(true);
    setScanMessage(null);
    try {
      const res = await fetch("/api/vocab/senses/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          onlyUnscanned,
          replaceExisting: !onlyUnscanned,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setScanMessage(data.error || "Sense scan failed.");
      } else {
        setScanMessage(
          `Scanned ${data.scannedCount} entries: found ${data.polysemousFound} multi-sense words & ${data.ambiguousFound ?? 0} ambiguous/inscrutable phrases.`
        );
        await onRefreshAll();
      }
    } catch {
      setScanMessage("Network error while scanning senses.");
    } finally {
      setIsScanningSenses(false);
    }
  };

  const handleToggleSenseEnabled = async (
    wordId: number,
    senseId: number,
    enabled: boolean
  ) => {
    const res = await fetch(`/api/vocab/words/${wordId}/senses/${senseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled }),
    });
    if (res.ok) {
      await onRefreshAll();
    }
  };

  const handleStartEditSense = (sense: WordSense) => {
    setSenseError(null);
    setEditingSenseId(sense.id);
    setEditSensePos(sense.partOfSpeech);
    setEditSenseLabel(sense.label);
    setEditSenseDef(sense.definition);
    setEditSenseReg(sense.registerTag);
  };

  const handleSaveEditSense = async (wordId: number, senseId: number) => {
    if (!editSenseDef.trim() || isSavingSense) return;
    setIsSavingSense(true);
    setSenseError(null);
    try {
      const res = await fetch(`/api/vocab/words/${wordId}/senses/${senseId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          partOfSpeech: editSensePos.trim().toLowerCase(),
          label:
            editSenseLabel.trim().toLowerCase() ||
            editSenseDef.trim().slice(0, 42).toLowerCase(),
          definition: editSenseDef.trim(),
          registerTag: editSenseReg,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSenseError(data.error || "Could not save meaning.");
        return;
      }
      setEditingSenseId(null);
      await onRefreshAll();
    } finally {
      setIsSavingSense(false);
    }
  };

  const handleDeleteSense = async (wordId: number, senseId: number) => {
    if (!window.confirm("Remove this meaning from the word?")) return;
    setSenseError(null);
    const res = await fetch(`/api/vocab/words/${wordId}/senses/${senseId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      if (editingSenseId === senseId) setEditingSenseId(null);
      await onRefreshAll();
    }
  };

  const handleAddSense = async (wordId: number) => {
    if (!newSenseDef.trim()) return;
    setSenseError(null);
    const res = await fetch(`/api/vocab/words/${wordId}/senses`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        partOfSpeech: newSensePos.trim().toLowerCase(),
        label: newSenseLabel.trim().toLowerCase(),
        definition: newSenseDef.trim(),
        registerTag: newSenseReg,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setSenseError(data.error || "Could not add meaning.");
      return;
    }
    setNewSensePos("");
    setNewSenseLabel("");
    setNewSenseDef("");
    setNewSenseReg("secondary");
    await onRefreshAll();
  };

  const handleDismissClarityFlag = async (wordId: number) => {
    const res = await fetch(`/api/vocab/words/${wordId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ meaningClarity: "clear", clarityReason: "" }),
    });
    if (res.ok) {
      await onRefreshAll();
    }
  };

  const handleOpenClarify = (word: VocabWord) => {
    setSenseError(null);
    setExpandedSenseWordId(word.id);
    if (word.senses.length > 0) {
      handleStartEditSense(word.senses[0]);
    } else {
      setEditingSenseId(null);
      setNewSensePos(word.kind === "idiom" ? "phrase" : "word");
      setNewSenseReg("primary");
    }
  };

  const handleDetectWordSenses = async (wordId: number) => {
    setDetectingWordId(wordId);
    try {
      const res = await fetch(`/api/vocab/words/${wordId}/senses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "detect", replaceExisting: true }),
      });
      if (res.ok) {
        await onRefreshAll();
      }
    } finally {
      setDetectingWordId(null);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTerm.trim() || isAdding) return;
    setIsAdding(true);
    setAddFeedback(null);
    try {
      const res = await fetch("/api/vocab/words", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: newTerm.trim(),
          kind: newKind,
          notes: newNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddFeedback(data.error || "Could not add entry.");
      } else {
        setNewTerm("");
        setNewNotes("");
        setAddFeedback(
          data.created
            ? `Added "${data.word.term}" to lexicon.`
            : `"${data.word.term}" already exists in lexicon.`
        );
        await onRefreshAll();
      }
    } finally {
      setIsAdding(false);
    }
  };

  const handleSaveEdit = async (id: number) => {
    const res = await fetch(`/api/vocab/words/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        term: editTerm.trim(),
        kind: editKind,
        notes: editNotes.trim(),
      }),
    });
    if (res.ok) {
      setEditingId(null);
      await onRefreshAll();
    }
  };

  const handleDelete = async (id: number, term: string) => {
    if (!window.confirm(`Delete "${term}" from your lexicon?`)) return;
    const res = await fetch(`/api/vocab/words/${id}`, { method: "DELETE" });
    if (res.ok) {
      await onRefreshAll();
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
      {/* Left: Add Entry + Lexicon Browser */}
      <div className="flex flex-col gap-4">
        <section className="fui-zone p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10px] tracking-[0.2em] text-[#3cc9e8]">
              ADD NEW WORD OR PHRASE / IDIOM
            </span>
            {onOpenBulkAdd && (
              <button
                type="button"
                onClick={onOpenBulkAdd}
                className="border border-[#3cc9e8]/45 px-2.5 py-0.5 font-mono text-[9px] tracking-[0.14em] text-[#3cc9e8] hover:bg-[#3cc9e8] hover:text-[#05080a]"
              >
                + BULK PASTE / AUTO-DEFINE
              </button>
            )}
          </div>
          <form
            onSubmit={handleAdd}
            className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_150px]"
          >
            <input
              type="text"
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder='e.g. "ephemeral" or "Strong opinions, loosely held"'
              className="border border-[#3cc9e8]/30 bg-[#06090c] px-3 py-2 font-sans text-sm text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
            />
            <select
              value={newKind}
              onChange={(e) => setNewKind(e.target.value as VocabKind)}
              className="border border-[#3cc9e8]/30 bg-[#06090c] px-2.5 py-2 font-mono text-xs text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
            >
              <option value="word">VOCAB WORD</option>
              <option value="idiom">IDIOM / QUOTE</option>
            </select>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Optional nuance / context note..."
              className="border border-[#3cc9e8]/22 bg-[#06090c] px-3 py-2 font-mono text-xs text-[#c8dce2] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
            />
            <button
              type="submit"
              disabled={isAdding || !newTerm.trim()}
              className="border border-[#3cc9e8] bg-[#3cc9e8]/18 px-4 py-2 font-mono text-xs font-semibold tracking-[0.16em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-40"
            >
              {isAdding ? "ADDING..." : "+ ADD ENTRY"}
            </button>
          </form>
          {addFeedback && (
            <div className="mt-2 font-mono text-[11px] text-[#3cc9e8]">
              {addFeedback}
            </div>
          )}
        </section>

        <section className="fui-zone p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[10px] tracking-[0.2em] text-[#ddf4f9]">
                FULL LEXICON ({filtered.length} / {words.length} ENTRIES)
              </span>
              <button
                type="button"
                onClick={() => setOnlyMultiSense((v) => !v)}
                className={`border px-2 py-0.5 font-mono text-[9px] tracking-[0.14em] transition-colors ${
                  onlyMultiSense
                    ? "border-[#3cc9e8] bg-[#3cc9e8]/18 text-[#ddf4f9]"
                    : "border-[#3cc9e8]/25 text-[#789198] hover:border-[#3cc9e8]/60 hover:text-[#c8dce2]"
                }`}
              >
                MULTI-SENSE ONLY ({overview.stats.polysemousWordsCount})
              </button>
              <button
                type="button"
                onClick={() => setOnlyNeedsClarity((v) => !v)}
                className={`border px-2 py-0.5 font-mono text-[9px] tracking-[0.14em] transition-colors ${
                  onlyNeedsClarity
                    ? "border-[#ed6748] bg-[#ed6748]/20 text-[#ff9d86]"
                    : overview.stats.ambiguousPhrasesCount > 0
                      ? "border-[#ed6748]/55 bg-[#ed6748]/10 text-[#ff9379] hover:bg-[#ed6748]/20"
                      : "border-[#3cc9e8]/25 text-[#789198] hover:border-[#3cc9e8]/60 hover:text-[#c8dce2]"
                }`}
              >
                NEEDS CLARITY ({overview.stats.ambiguousPhrasesCount})
              </button>
            </div>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search word, note, or sense..."
              className="w-full border border-[#3cc9e8]/28 bg-[#06090c] px-3 py-1.5 font-mono text-xs text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none sm:w-64"
            />
          </div>

          <div className="max-h-[540px] divide-y divide-[#3cc9e8]/10 overflow-y-auto pr-1">
            {filtered.map((w) => {
              const isEditing = editingId === w.id;
              const isSenseOpen = expandedSenseWordId === w.id;
              return (
                <div key={w.id} className="py-2.5">
                  {isEditing ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={editTerm}
                          onChange={(e) => setEditTerm(e.target.value)}
                          className="flex-1 border border-[#3cc9e8]/45 bg-[#06090c] px-2.5 py-1 text-sm text-[#ddf4f9]"
                        />
                        <select
                          value={editKind}
                          onChange={(e) =>
                            setEditKind(e.target.value as VocabKind)
                          }
                          className="border border-[#3cc9e8]/45 bg-[#06090c] px-2 py-1 font-mono text-xs text-[#ddf4f9]"
                        >
                          <option value="word">WORD</option>
                          <option value="idiom">IDIOM</option>
                        </select>
                      </div>
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Notes..."
                        className="border border-[#3cc9e8]/25 bg-[#06090c] px-2.5 py-1 font-mono text-xs text-[#c8dce2]"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveEdit(w.id)}
                          className="border border-[#3cc9e8] bg-[#3cc9e8]/15 px-3 py-1 font-mono text-[10px] text-[#ddf4f9]"
                        >
                          SAVE
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="border border-[#3cc9e8]/25 px-3 py-1 font-mono text-[10px] text-[#789198]"
                        >
                          CANCEL
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-sans text-sm text-[#e4f6fa]">
                              {w.term}
                            </span>
                            <span className="border border-[#3cc9e8]/20 px-1.5 py-0.5 font-mono text-[8px] text-[#6d8a93]">
                              {w.kind.toUpperCase()}
                            </span>
                            {w.enabledSenseCount >= 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingSenseId(null);
                                  setSenseError(null);
                                  setExpandedSenseWordId(
                                    isSenseOpen ? null : w.id
                                  );
                                }}
                                className="border border-[#3cc9e8]/45 bg-[#3cc9e8]/10 px-1.5 py-0.5 font-mono text-[8px] text-[#3cc9e8] hover:bg-[#3cc9e8]/20"
                              >
                                {w.enabledSenseCount} MEANINGS{" "}
                                {isSenseOpen ? "▴" : "▾"}
                              </button>
                            )}
                            {w.meaningClarity !== "clear" && (
                              <button
                                type="button"
                                onClick={() => handleOpenClarify(w)}
                                className="border border-[#ed6748]/70 bg-[#ed6748]/16 px-1.5 py-0.5 font-mono text-[8px] font-semibold tracking-[0.12em] text-[#ff9379] hover:bg-[#ed6748] hover:text-[#05080a]"
                              >
                                {w.meaningClarity === "inscrutable"
                                  ? "INSCRUTABLE MEANING"
                                  : "AMBIGUOUS MEANING"}
                              </button>
                            )}
                            <span className="font-mono text-[9px] text-[#526970]">
                              {w.source.toUpperCase()}
                            </span>
                          </div>
                          {w.meaningClarity !== "clear" && (
                            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 border border-[#ed6748]/40 bg-[#1a0d0c]/85 px-2.5 py-1.5">
                              <p className="min-w-0 flex-1 text-[11px] leading-snug text-[#f2b3a4]">
                                <span className="mr-1.5 font-mono text-[9px] font-semibold tracking-[0.14em] text-[#ed6748]">
                                  CLARITY FLAG:
                                </span>
                                {w.clarityReason ||
                                  "Meaning is ambiguous or context-dependent. Add your intended meaning so quizzes test the right concept."}
                              </p>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenClarify(w)}
                                  className="border border-[#ed6748] bg-[#ed6748]/20 px-2 py-0.5 font-mono text-[8px] font-semibold tracking-[0.12em] text-[#ffd0c5] hover:bg-[#ed6748] hover:text-[#05080a]"
                                >
                                  CLARIFY MEANING
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDismissClarityFlag(w.id)
                                  }
                                  className="border border-[#789198]/35 px-2 py-0.5 font-mono text-[8px] text-[#9eb5bc] hover:border-[#ddf4f9] hover:text-[#ddf4f9]"
                                >
                                  MARK CLEAR
                                </button>
                              </div>
                            </div>
                          )}
                          {/* Concise inline meaning preview when collapsed */}
                          {!isSenseOpen && w.senses.length > 0 && (
                            <div className="mt-1 space-y-0.5">
                              {w.senses.map((s) => (
                                <p
                                  key={s.id}
                                  className={`text-xs leading-snug ${
                                    s.enabled
                                      ? "text-[#8ea6ae]"
                                      : "text-[#586d74] line-through"
                                  }`}
                                >
                                  {w.senses.length >= 2 && (
                                    <span className="mr-1 font-mono text-[9px] text-[#3cc9e8]">
                                      #{s.senseIndex}
                                    </span>
                                  )}
                                  {s.partOfSpeech && (
                                    <span className="mr-1.5 font-mono text-[10px] italic text-[#6d8a93]">
                                      ({s.partOfSpeech})
                                    </span>
                                  )}
                                  <span className="text-[#c8dce2]">
                                    {s.definition}
                                  </span>
                                </p>
                              ))}
                            </div>
                          )}
                          {w.notes && (
                            <p className="mt-0.5 font-mono text-[11px] text-[#6d868f]">
                              note: {w.notes}
                            </p>
                          )}
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingSenseId(null);
                              setSenseError(null);
                              setExpandedSenseWordId(
                                isSenseOpen ? null : w.id
                              );
                            }}
                            className={`border px-2 py-0.5 font-mono text-[9px] ${
                              isSenseOpen
                                ? "border-[#3cc9e8] bg-[#3cc9e8]/15 text-[#ddf4f9]"
                                : "border-[#3cc9e8]/25 text-[#7b969e] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                            }`}
                          >
                            {isSenseOpen
                              ? "HIDE MEANINGS"
                              : `MEANINGS (${w.senses.length})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(w.id);
                              setEditTerm(w.term);
                              setEditKind(w.kind);
                              setEditNotes(w.notes);
                            }}
                            className="border border-[#3cc9e8]/25 px-2 py-0.5 font-mono text-[9px] text-[#7b969e] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                          >
                            EDIT
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(w.id, w.term)}
                            className="border border-[#ed6748]/25 px-2 py-0.5 font-mono text-[9px] text-[#9b746c] hover:border-[#ed6748] hover:text-[#ed6748]"
                          >
                            DEL
                          </button>
                        </div>
                      </div>

                      {isSenseOpen && (
                        <div className="mt-2.5 border border-[#3cc9e8]/22 bg-[#060b10] p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[9px] tracking-[0.16em] text-[#7fa4b0]">
                              MEANINGS / SENSES FOR &ldquo;{w.term}&rdquo;
                            </span>
                            {overview.engine.geminiConfigured && (
                              <button
                                type="button"
                                disabled={detectingWordId === w.id}
                                onClick={() =>
                                  void handleDetectWordSenses(w.id)
                                }
                                className="border border-[#3cc9e8]/40 px-2 py-0.5 font-mono text-[9px] text-[#3cc9e8] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-45"
                              >
                                {detectingWordId === w.id
                                  ? "ANALYZING..."
                                  : "RE-DETECT MEANING"}
                              </button>
                            )}
                          </div>

                          {senseError && (
                            <div className="border border-[#ed6748]/55 bg-[#ed6748]/12 px-2.5 py-1.5 font-mono text-[10px] text-[#ff9d86]">
                              {senseError}
                            </div>
                          )}

                          {w.senses.length === 0 ? (
                            <p className="font-mono text-[10px] text-[#6d848c]">
                              No individual meanings stored yet. Run Auto-Detect
                              or add a custom meaning below.
                            </p>
                          ) : (
                            <div className="space-y-1.5">
                              {w.senses.map((s) => {
                                const isEditingThisSense =
                                  editingSenseId === s.id;
                                return (
                                  <div
                                    key={s.id}
                                    className={`border px-2.5 py-2 ${
                                      isEditingThisSense
                                        ? "border-[#3cc9e8]/65 bg-[#081219]"
                                        : s.enabled
                                          ? "border-[#3cc9e8]/20 bg-[#091016]"
                                          : "border-[#789198]/15 bg-[#05080b] opacity-55"
                                    }`}
                                  >
                                    {isEditingThisSense ? (
                                      <div className="space-y-2">
                                        <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.14em] text-[#3cc9e8]">
                                          <span>EDITING MEANING #{s.senseIndex}</span>
                                        </div>
                                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[100px_minmax(0,1fr)_130px]">
                                          <input
                                            type="text"
                                            value={editSensePos}
                                            onChange={(e) =>
                                              setEditSensePos(e.target.value)
                                            }
                                            placeholder="pos (verb)"
                                            className="border border-[#3cc9e8]/40 bg-[#05080b] px-2 py-1 font-mono text-[11px] text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
                                          />
                                          <input
                                            type="text"
                                            value={editSenseLabel}
                                            onChange={(e) =>
                                              setEditSenseLabel(e.target.value)
                                            }
                                            placeholder="short label (2–5 words)"
                                            className="border border-[#3cc9e8]/40 bg-[#05080b] px-2 py-1 font-sans text-xs text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
                                          />
                                          <select
                                            value={editSenseReg}
                                            onChange={(e) =>
                                              setEditSenseReg(
                                                e.target.value as SenseRegister
                                              )
                                            }
                                            className="border border-[#3cc9e8]/40 bg-[#05080b] px-2 py-1 font-mono text-[10px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                                          >
                                            <option value="primary">
                                              PRIMARY
                                            </option>
                                            <option value="secondary">
                                              SECONDARY
                                            </option>
                                            <option value="literary">
                                              LITERARY
                                            </option>
                                            <option value="contrasting">
                                              CONTRASTING
                                            </option>
                                          </select>
                                        </div>
                                        <textarea
                                          rows={2}
                                          value={editSenseDef}
                                          onChange={(e) =>
                                            setEditSenseDef(e.target.value)
                                          }
                                          placeholder="Full dictionary definition for this meaning..."
                                          className="w-full border border-[#3cc9e8]/40 bg-[#05080b] px-2.5 py-1.5 font-sans text-xs leading-snug text-[#e8f6fa] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
                                        />
                                        <div className="flex items-center justify-end gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setEditingSenseId(null)
                                            }
                                            className="border border-[#3cc9e8]/25 px-2.5 py-1 font-mono text-[9px] text-[#789198] hover:text-[#ddf4f9]"
                                          >
                                            CANCEL
                                          </button>
                                          <button
                                            type="button"
                                            disabled={
                                              isSavingSense ||
                                              !editSenseDef.trim()
                                            }
                                            onClick={() =>
                                              void handleSaveEditSense(
                                                w.id,
                                                s.id
                                              )
                                            }
                                            className="border border-[#3cc9e8] bg-[#3cc9e8]/20 px-3 py-1 font-mono text-[9px] font-semibold text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-45"
                                          >
                                            {isSavingSense
                                              ? "SAVING..."
                                              : "SAVE MEANING"}
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="font-mono text-[9px] text-[#3cc9e8]">
                                              #{s.senseIndex}
                                            </span>
                                            {s.partOfSpeech && (
                                              <span className="font-mono text-[9px] italic text-[#789198]">
                                                {s.partOfSpeech}
                                              </span>
                                            )}
                                            <span className="font-sans text-xs font-medium text-[#e8f6fa]">
                                              {s.label}
                                            </span>
                                            <span className="border border-[#789198]/25 px-1 py-0.5 font-mono text-[8px] text-[#789198]">
                                              {s.registerTag.toUpperCase()}
                                            </span>
                                            <span className="border border-[#789198]/25 px-1 py-0.5 font-mono text-[8px] text-[#9eb5bc]">
                                              {s.activeMastered
                                                ? "ACTIVE"
                                                : s.recallMastered
                                                  ? "RECALL"
                                                  : "OPEN"}
                                            </span>
                                          </div>
                                          <p className="mt-0.5 text-xs text-[#9eb5bc]">
                                            {s.definition}
                                          </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1">
                                          {onDrillSense && s.enabled && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                void onDrillSense(
                                                  w.id,
                                                  s.id,
                                                  "mixed"
                                                )
                                              }
                                              className="border border-[#3cc9e8]/40 px-1.5 py-0.5 font-mono text-[8px] text-[#3cc9e8] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                                            >
                                              DRILL
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleStartEditSense(s)
                                            }
                                            className="border border-[#3cc9e8]/30 px-1.5 py-0.5 font-mono text-[8px] text-[#9eb5bc] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                                          >
                                            EDIT
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleToggleSenseEnabled(
                                                w.id,
                                                s.id,
                                                !s.enabled
                                              )
                                            }
                                            className="border border-[#789198]/35 px-1.5 py-0.5 font-mono text-[8px] text-[#9eb5bc] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                                            title={
                                              s.enabled
                                                ? "Click to skip this meaning in drills"
                                                : "Click to include this meaning in drills"
                                            }
                                          >
                                            {s.enabled ? "ON" : "SKIP"}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleDeleteSense(w.id, s.id)
                                            }
                                            className="border border-[#ed6748]/25 px-1.5 py-0.5 font-mono text-[8px] text-[#9b746c] hover:border-[#ed6748] hover:text-[#ed6748]"
                                          >
                                            ✕
                                          </button>
                                        </div>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Manual Add Meaning inline */}
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void handleAddSense(w.id);
                            }}
                            className="space-y-1.5 border-t border-[#3cc9e8]/12 pt-2"
                          >
                            <div className="font-mono text-[9px] tracking-[0.14em] text-[#789198]">
                              + ADD ANOTHER MEANING
                            </div>
                            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-[90px_150px_120px_minmax(0,1fr)_auto]">
                              <input
                                type="text"
                                value={newSensePos}
                                onChange={(e) => setNewSensePos(e.target.value)}
                                placeholder="pos (verb)"
                                className="border border-[#3cc9e8]/22 bg-[#05080b] px-2 py-1 font-mono text-[10px] text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
                              />
                              <input
                                type="text"
                                value={newSenseLabel}
                                onChange={(e) =>
                                  setNewSenseLabel(e.target.value)
                                }
                                placeholder="short label"
                                className="border border-[#3cc9e8]/22 bg-[#05080b] px-2 py-1 font-mono text-[10px] text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
                              />
                              <select
                                value={newSenseReg}
                                onChange={(e) =>
                                  setNewSenseReg(
                                    e.target.value as SenseRegister
                                  )
                                }
                                className="border border-[#3cc9e8]/22 bg-[#05080b] px-2 py-1 font-mono text-[10px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                              >
                                <option value="primary">PRIMARY</option>
                                <option value="secondary">SECONDARY</option>
                                <option value="literary">LITERARY</option>
                                <option value="contrasting">CONTRASTING</option>
                              </select>
                              <input
                                type="text"
                                value={newSenseDef}
                                onChange={(e) => setNewSenseDef(e.target.value)}
                                placeholder="Full definition for this meaning..."
                                className="border border-[#3cc9e8]/22 bg-[#05080b] px-2 py-1 font-mono text-[10px] text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none"
                              />
                              <button
                                type="submit"
                                disabled={!newSenseDef.trim()}
                                className="border border-[#3cc9e8]/60 bg-[#3cc9e8]/15 px-2.5 py-1 font-mono text-[9px] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-40"
                              >
                                + ADD
                              </button>
                            </div>
                          </form>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>

      {/* Right: Hybrid AI Engine & Google Drive Sync Console */}
      <aside className="flex flex-col gap-4">
        <section className="fui-zone p-4">
          <div className="font-mono text-[10px] tracking-[0.2em] text-[#3cc9e8]">
            HYBRID GENERATION ENGINE
          </div>

          <div className="mt-3 border border-[#3cc9e8]/22 bg-[#070b0f] p-3">
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span className="text-[#789198]">GEMINI LIVE API</span>
              <span
                className={
                  overview.engine.geminiConfigured
                    ? "text-[#3cc9e8]"
                    : "text-[#ed6748]"
                }
              >
                {overview.engine.geminiConfigured ? "ACTIVE" : "NOT CONFIGURED"}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[10px]">
              <span className="text-[#789198]">MODEL</span>
              <span className="text-[#ddf4f9]">
                {overview.engine.geminiModel}
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between font-mono text-[10px]">
              <span className="text-[#789198]">SQLITE QUESTION CACHE</span>
              <span className="text-[#3cc9e8]">
                {overview.stats.cachedQuestionsCount} QUESTIONS
              </span>
            </div>
          </div>

          {!overview.engine.geminiConfigured && (
            <p className="mt-2.5 text-xs leading-relaxed text-[#8ba4ac]">
              Currently serving from your local curated SQLite question cache.
              Add <code className="text-[#ddf4f9]">GEMINI_API_KEY</code> to{" "}
              <code className="text-[#ddf4f9]">~/controltower/.env</code> to
              enable infinite non-repeating live generation for all{" "}
              {overview.stats.totalWords} entries.
            </p>
          )}
        </section>

        <section className="fui-zone p-4">
          <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.2em]">
            <span className="text-[#3cc9e8]">MULTI-SENSE COVERAGE</span>
            <span className="text-[#9eb5bc]">OPTION A // FULL</span>
          </div>

          <div className="mt-3 space-y-2 border border-[#3cc9e8]/20 bg-[#070b0f] p-3 font-mono text-[10px]">
            <div className="flex justify-between gap-2">
              <span className="text-[#789198]">MULTI-SENSE WORDS</span>
              <span className="text-[#3cc9e8]">
                {overview.stats.polysemousWordsCount}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#789198]">TRACKED SENSES</span>
              <span className="text-[#ddf4f9]">
                {overview.stats.totalSensesCount}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#789198]">ACTIVE MASTERED SENSES</span>
              <span className="text-[#9eb5bc]">
                {overview.stats.sensesMasteredCount}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#789198]">AMBIGUOUS / INSCRUTABLE</span>
              <span
                className={
                  overview.stats.ambiguousPhrasesCount > 0
                    ? "font-semibold text-[#ed6748]"
                    : "text-[#9eb5bc]"
                }
              >
                {overview.stats.ambiguousPhrasesCount}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#789198]">UNSCANNED ENTRIES</span>
              <span className="text-[#9eb5bc]">
                {overview.stats.unscannedWordsCount}
              </span>
            </div>
          </div>

          {overview.engine.geminiConfigured && (
            <div className="mt-3 flex flex-col gap-2">
              <button
                type="button"
                disabled={isScanningSenses}
                onClick={() => void handleScanLexiconSenses(true)}
                className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/18 px-4 py-2 font-mono text-xs font-semibold tracking-[0.16em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
              >
                {isScanningSenses
                  ? "SCANNING LEXICON..."
                  : overview.stats.unscannedWordsCount > 0
                    ? `SCAN ${overview.stats.unscannedWordsCount} UNSCANNED ENTRIES`
                    : "CHECK FOR UNSCANNED ENTRIES"}
              </button>
              <button
                type="button"
                disabled={isScanningSenses}
                onClick={() => void handleScanLexiconSenses(false)}
                className="border border-[#3cc9e8]/30 px-3 py-1.5 font-mono text-[10px] tracking-[0.12em] text-[#7fa4b0] hover:border-[#3cc9e8] hover:text-[#ddf4f9] disabled:opacity-45"
              >
                RE-SCAN FULL LEXICON
              </button>
            </div>
          )}

          {scanMessage && (
            <div className="mt-2.5 border border-[#3cc9e8]/40 bg-[#3cc9e8]/10 p-2.5 font-mono text-[10px] text-[#ddf4f9]">
              {scanMessage}
            </div>
          )}
        </section>

        <section className="fui-zone p-4">
          <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.2em]">
            <span className="text-[#3cc9e8]">GOOGLE DRIVE &amp; SHEETS SYNC</span>
            <span
              className={
                overview.engine.driveConnected
                  ? "text-[#3cc9e8]"
                  : "text-[#789198]"
              }
            >
              {overview.engine.driveConnected ? "CONNECTED" : "OFFLINE"}
            </span>
          </div>

          <div className="mt-3 space-y-2 border border-[#3cc9e8]/20 bg-[#070b0f] p-3 font-mono text-[10px]">
            <div className="flex justify-between gap-2">
              <span className="text-[#6d848c]">ACCOUNT</span>
              <span className="truncate text-[#ddf4f9]">
                {overview.engine.driveAccountEmail ?? "Not linked"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6d848c]">LAST DOC PULL</span>
              <span className="text-[#9cb4bc]">
                {overview.engine.lastDrivePullAt
                  ? overview.engine.lastDrivePullAt.slice(0, 16).replace("T", " ")
                  : "Seeded on init"}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-[#6d848c]">LAST SHEET PUSH</span>
              <span className="text-[#9cb4bc]">
                {overview.engine.lastSheetPushAt
                  ? overview.engine.lastSheetPushAt.slice(0, 16).replace("T", " ")
                  : "Never"}
              </span>
            </div>
          </div>

          <div className="mt-3 flex flex-col gap-2">
            {!overview.engine.driveConnected ? (
              <a
                href="/api/auth/google?drive_sync=1&next=/vocab"
                className="fui-chamfer block border border-[#3cc9e8] bg-[#3cc9e8]/18 px-4 py-2.5 text-center font-mono text-xs font-semibold tracking-[0.16em] text-[#ddf4f9] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a]"
              >
                CONNECT GOOGLE DRIVE &amp; SHEETS
              </a>
            ) : (
              <>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void onSyncDrive("both")}
                  className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/18 px-4 py-2 font-mono text-xs font-semibold tracking-[0.16em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
                >
                  {isSyncing ? "SYNCING..." : "FULL TWO-WAY SYNC"}
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void onSyncDrive("pull")}
                    className="border border-[#3cc9e8]/40 px-3 py-1.5 font-mono text-[10px] tracking-[0.12em] text-[#3cc9e8] hover:bg-[#3cc9e8]/15 disabled:opacity-50"
                  >
                    PULL DOC WORDS
                  </button>
                  <button
                    type="button"
                    disabled={isSyncing}
                    onClick={() => void onSyncDrive("push")}
                    className="border border-[#3cc9e8]/40 px-3 py-1.5 font-mono text-[10px] tracking-[0.12em] text-[#3cc9e8] hover:bg-[#3cc9e8]/15 disabled:opacity-50"
                  >
                    PUSH TO SHEET
                  </button>
                </div>
                <button
                  type="button"
                  disabled={isSyncing}
                  onClick={() => void onDisconnectDrive()}
                  className="mt-1 border border-[#ed6748]/30 px-3 py-1 font-mono text-[9px] tracking-[0.14em] text-[#9b746c] hover:border-[#ed6748] hover:text-[#ed6748]"
                >
                  DISCONNECT DRIVE TOKEN
                </button>
              </>
            )}
          </div>

          {syncMessage && (
            <div className="mt-3 border border-[#3cc9e8]/45 bg-[#3cc9e8]/10 p-2.5 font-mono text-[10px] text-[#ddf4f9]">
              {syncMessage}
            </div>
          )}
          {syncError && (
            <div className="mt-3 border border-[#ed6748]/55 bg-[#ed6748]/12 p-2.5 font-mono text-[10px] text-[#ff9d86]">
              {syncError}
            </div>
          )}

          <div className="mt-4 flex flex-col gap-1.5 border-t border-[#3cc9e8]/15 pt-3 font-mono text-[10px]">
            <a
              href={`https://docs.google.com/document/d/${overview.engine.driveDocId}/edit`}
              target="_blank"
              rel="noreferrer"
              className="text-[#7fa2ad] hover:text-[#3cc9e8]"
            >
              ↗ OPEN VOCABULARY LIST DOC
            </a>
            <a
              href={`https://docs.google.com/spreadsheets/d/${overview.engine.sheetId}/edit`}
              target="_blank"
              rel="noreferrer"
              className="text-[#7fa2ad] hover:text-[#3cc9e8]"
            >
              ↗ OPEN MASTERY TRACKER SHEET
            </a>
          </div>
        </section>
      </aside>
    </div>
  );
}
