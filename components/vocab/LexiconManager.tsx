"use client";

import { useMemo, useState } from "react";
import type { VocabKind, VocabOverview, VocabWord } from "@/lib/vocab/types";

interface LexiconManagerProps {
  overview: VocabOverview;
  words: VocabWord[];
  onRefreshAll: () => Promise<void>;
  onOpenBulkAdd?: () => void;
  onSyncDrive: (direction: "pull" | "push" | "both") => Promise<void>;
  onDisconnectDrive: () => Promise<void>;
  isSyncing: boolean;
  syncMessage: string | null;
  syncError: string | null;
}

export function LexiconManager({
  overview,
  words,
  onRefreshAll,
  onOpenBulkAdd,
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
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editTerm, setEditTerm] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editKind, setEditKind] = useState<VocabKind>("word");

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = q
      ? words.filter(
          (w) =>
            w.term.toLowerCase().includes(q) ||
            w.notes.toLowerCase().includes(q)
        )
      : words;
    return [...list].sort((a, b) => b.id - a.id);
  }, [search, words]);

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
            <span className="font-mono text-[10px] tracking-[0.2em] text-[#ddf4f9]">
              FULL LEXICON ({words.length} ENTRIES)
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search lexicon..."
              className="w-full border border-[#3cc9e8]/28 bg-[#06090c] px-3 py-1.5 font-mono text-xs text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none sm:w-64"
            />
          </div>

          <div className="max-h-[540px] divide-y divide-[#3cc9e8]/10 overflow-y-auto pr-1">
            {filtered.map((w) => {
              const isEditing = editingId === w.id;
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
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-sans text-sm text-[#e4f6fa]">
                            {w.term}
                          </span>
                          <span className="border border-[#3cc9e8]/20 px-1.5 py-0.5 font-mono text-[8px] text-[#6d8a93]">
                            {w.kind.toUpperCase()}
                          </span>
                          <span className="font-mono text-[9px] text-[#526970]">
                            {w.source.toUpperCase()}
                          </span>
                        </div>
                        {w.notes && (
                          <p className="mt-0.5 font-mono text-[11px] text-[#7b969e]">
                            {w.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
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
