"use client";

import { useMemo, useState } from "react";
import {
  DIMENSION_LABELS,
  type DrillFormat,
  type VocabOverview,
  type VocabWord,
  type WordPriority,
} from "@/lib/vocab/types";

interface MasteryMatrixProps {
  overview: VocabOverview;
  words: VocabWord[];
  isLoading: boolean;
  isStartingQuiz: boolean;
  onDrillWord: (wordId: number, format?: DrillFormat) => Promise<void>;
}

type FilterKey = "all" | WordPriority | "idiom";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "ALL" },
  { key: "high", label: "HIGH PRIORITY" },
  { key: "medium", label: "RECOVERED" },
  { key: "low", label: "RECALL MASTERED" },
  { key: "active", label: "ACTIVE MASTERED" },
  { key: "untested", label: "UNTESTED" },
  { key: "idiom", label: "IDIOMS & QUOTES" },
];

export function MasteryMatrix({
  overview,
  words,
  isLoading,
  isStartingQuiz,
  onDrillWord,
}: MasteryMatrixProps) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [query, setQuery] = useState<string>("");

  const filteredWords = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = words.filter((w) => {
      if (filter === "idiom") {
        if (w.kind !== "idiom") return false;
      } else if (filter !== "all") {
        if (w.priority !== filter) return false;
      }
      if (!q) return true;
      return (
        w.term.toLowerCase().includes(q) ||
        w.notes.toLowerCase().includes(q) ||
        (w.lastDistractor ?? "").toLowerCase().includes(q) ||
        (w.lastProductionSentence ?? "").toLowerCase().includes(q)
      );
    });

    const rank: Record<WordPriority, number> = {
      high: 0,
      medium: 1,
      low: 2,
      active: 3,
      untested: 4,
    };
    return [...list].sort((a, b) => {
      if (rank[a.priority] !== rank[b.priority]) {
        return rank[a.priority] - rank[b.priority];
      }
      if (a.attempts !== b.attempts) return b.attempts - a.attempts;
      return a.term.localeCompare(b.term);
    });
  }, [filter, query, words]);

  return (
    <div className="flex flex-col gap-4">
      {/* Two-Stage Mastery KPI Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            OVERALL ACCURACY
          </div>
          <div className="chroma-teal mt-1 font-sans text-2xl font-light">
            {overview.stats.overallAccuracy}%
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            {overview.stats.totalCorrect}/{overview.stats.totalAttempts} ATTEMPTS
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#ed6748]">
            ACTIVE MISSES
          </div>
          <div className="chroma-red mt-1 font-sans text-2xl font-light">
            {overview.stats.highPriorityCount}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            HIGH PRIORITY QUEUE
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            RECOVERED
          </div>
          <div className="chroma-white mt-1 font-sans text-2xl font-light">
            {overview.stats.mediumPriorityCount}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            MEDIUM REINFORCEMENT
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#3cc9e8]">
            RECALL MASTERED
          </div>
          <div className="chroma-teal mt-1 font-sans text-2xl font-light">
            {overview.stats.recallMasteredCount}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            READY FOR WRITING
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            ACTIVE MASTERED
          </div>
          <div className="mt-1 font-sans text-2xl font-light text-[#9eb5bc]">
            {overview.stats.activeMasteredCount}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            RECALL + PRODUCTION
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            UNTESTED BACKLOG
          </div>
          <div className="chroma-white mt-1 font-sans text-2xl font-light">
            {overview.stats.untestedWords}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            OF {overview.stats.totalWords} ENTRIES
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <section className="fui-zone p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((f) => {
              const active = filter === f.key;
              return (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setFilter(f.key)}
                  className={`border px-2.5 py-1 font-mono text-[10px] tracking-[0.14em] transition-colors ${
                    active
                      ? f.key === "high"
                        ? "border-[#ed6748] bg-[#ed6748]/18 text-[#ff9d86]"
                        : f.key === "active"
                          ? "border-[#39e58c] bg-[#39e58c]/18 text-[#9ff7c8]"
                          : "border-[#3cc9e8] bg-[#3cc9e8]/15 text-[#ddf4f9]"
                      : "border-[#3cc9e8]/20 text-[#6e858d] hover:border-[#3cc9e8]/50 hover:text-[#c8dce2]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter word, idiom, sentence, or distractor..."
              className="w-full border border-[#3cc9e8]/28 bg-[#06090c] px-3 py-1.5 font-mono text-xs text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none lg:w-72"
            />
            <span className="shrink-0 font-mono text-[10px] text-[#6d848c]">
              {filteredWords.length} ROWS
            </span>
          </div>
        </div>

        {/* Two-Stage Mastery Table */}
        <div className="mt-4 overflow-x-auto">
          {isLoading ? (
            <div className="py-10 text-center font-mono text-xs text-[#6d848c]">
              LOADING MASTERY TELEMETRY...
            </div>
          ) : filteredWords.length === 0 ? (
            <div className="py-10 text-center font-mono text-xs text-[#6d848c]">
              NO MATCHING ENTRIES.
            </div>
          ) : (
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#3cc9e8]/25 font-mono text-[9px] tracking-[0.18em] text-[#627a82]">
                  <th className="py-2 pr-3">TERM / SAVED SENTENCE</th>
                  <th className="py-2 px-2">STAGE</th>
                  <th className="py-2 px-2">ACCURACY</th>
                  <th className="py-2 px-2">PRODUCTION</th>
                  <th className="py-2 px-2">LAST TESTED</th>
                  <th className="py-2 px-2">DIMENSIONS</th>
                  <th className="py-2 pl-2 text-right">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3cc9e8]/10 text-xs">
                {filteredWords.map((w) => {
                  const pct =
                    w.accuracy !== null ? Math.round(w.accuracy * 100) : null;
                  const priorityBadge =
                    w.priority === "high"
                      ? "border-[#ed6748]/65 bg-[#ed6748]/14 text-[#ff9379]"
                      : w.priority === "active"
                        ? "border-[#39e58c]/70 bg-[#39e58c]/14 text-[#8ff5bd]"
                        : w.priority === "low"
                          ? "border-[#3cc9e8]/60 bg-[#3cc9e8]/12 text-[#4bd0ec]"
                          : w.priority === "medium"
                            ? "border-[#ddf4f9]/45 bg-[#ddf4f9]/10 text-[#ddf4f9]"
                            : "border-[#3cc9e8]/18 text-[#5c727a]";

                  return (
                    <tr
                      key={w.id}
                      className="transition-colors hover:bg-[#3cc9e8]/[0.04]"
                    >
                      <td className="py-2.5 pr-3 max-w-md">
                        <div className="flex items-center gap-2">
                          <span className="font-sans text-sm font-medium text-[#e4f6fa]">
                            {w.term}
                          </span>
                          {w.kind === "idiom" && (
                            <span className="border border-[#3cc9e8]/25 px-1.5 py-0.5 font-mono text-[8px] tracking-[0.14em] text-[#6d8a93]">
                              IDIOM
                            </span>
                          )}
                        </div>
                        {w.lastProductionSentence && (
                          <p className="mt-1 text-[11px] italic leading-snug text-[#83a69b]">
                            &ldquo;{w.lastProductionSentence}&rdquo;
                          </p>
                        )}
                        {!w.lastProductionSentence && w.lastDistractor && (
                          <p className="mt-0.5 font-mono text-[10px] text-[#b47c70]">
                            last miss: &ldquo;{w.lastDistractor}&rdquo;
                          </p>
                        )}
                      </td>

                      <td className="py-2.5 px-2">
                        <span
                          className={`inline-block border px-2 py-0.5 font-mono text-[9px] tracking-[0.12em] ${priorityBadge}`}
                        >
                          {w.priorityLabel}
                        </span>
                      </td>

                      <td className="py-2.5 px-2 font-mono">
                        {pct !== null ? (
                          <div className="flex items-center gap-2">
                            <span
                              className={
                                pct === 0
                                  ? "text-[#ed6748]"
                                  : pct === 100
                                    ? "text-[#39e58c]"
                                    : "text-[#ddf4f9]"
                              }
                            >
                              {pct}%
                            </span>
                            <span className="text-[10px] text-[#5e747c]">
                              ({w.correct}/{w.attempts})
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#4c6168]">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-2 font-mono text-[10px]">
                        {w.productionAttempts > 0 ? (
                          <span
                            className={
                              w.productionPassed > 0
                                ? "text-[#39e58c]"
                                : "text-[#ed6748]"
                            }
                          >
                            {w.productionPassed}/{w.productionAttempts}
                            {w.lastProductionScore !== null
                              ? ` (${w.lastProductionScore})`
                              : ""}
                          </span>
                        ) : w.priority === "low" ? (
                          <span className="text-[#4bd0ec]">ready to write</span>
                        ) : (
                          <span className="text-[#4c6168]">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-2 font-mono text-[11px] text-[#8ba5ad]">
                        {w.lastTestedAt ?? "—"}
                      </td>

                      <td className="py-2.5 px-2">
                        <div className="flex flex-wrap gap-1">
                          {w.questionTypesTested.length > 0 ? (
                            w.questionTypesTested.map((d) => (
                              <span
                                key={d}
                                className={`border px-1.5 py-0.5 font-mono text-[8px] ${
                                  d === "active_production"
                                    ? "border-[#39e58c]/45 text-[#8ff5bd]"
                                    : "border-[#3cc9e8]/22 text-[#7ea0aa]"
                                }`}
                              >
                                {DIMENSION_LABELS[d]
                                  .replace("Subtle Distractor Distinctions", "Distractors")
                                  .replace("Nuanced Context", "Context")
                                  .replace("Active Production", "Write")}
                              </span>
                            ))
                          ) : (
                            <span className="font-mono text-[10px] text-[#4a5e66]">
                              —
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2.5 pl-2 text-right">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={isStartingQuiz}
                            onClick={() => void onDrillWord(w.id, "write")}
                            className="border border-[#39e58c]/45 px-2 py-1 font-mono text-[9px] tracking-[0.12em] text-[#8ff5bd] transition-colors hover:bg-[#39e58c] hover:text-[#040a07] disabled:opacity-45"
                            title="Launch a Sentence Forge writing drill targeting this word"
                          >
                            WRITE
                          </button>
                          <button
                            type="button"
                            disabled={isStartingQuiz}
                            onClick={() => void onDrillWord(w.id, "mixed")}
                            className="border border-[#3cc9e8]/45 px-2 py-1 font-mono text-[9px] tracking-[0.12em] text-[#3cc9e8] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-45"
                          >
                            DRILL
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
