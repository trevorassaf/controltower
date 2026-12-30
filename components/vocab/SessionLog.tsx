"use client";

import { useState } from "react";
import { DIMENSION_LABELS, type QuizSessionView } from "@/lib/vocab/types";

interface SessionLogProps {
  sessions: QuizSessionView[];
  isLoading: boolean;
  onResumeSession: (sessionId: number) => Promise<void>;
}

export function SessionLog({
  sessions,
  isLoading,
  onResumeSession,
}: SessionLogProps) {
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const completed = sessions
    .filter((s) => s.status === "completed")
    .slice(0, 16)
    .reverse();

  return (
    <div className="flex flex-col gap-4">
      {/* Accuracy Trend Chart */}
      <section className="fui-zone p-4">
        <div className="mb-3 flex items-center justify-between font-mono text-[10px] tracking-[0.18em]">
          <span className="text-[#ddf4f9]">SESSION ACCURACY TREND</span>
          <span className="text-[#3cc9e8]">
            LAST {completed.length} COMPLETED DRILLS
          </span>
        </div>

        {completed.length === 0 ? (
          <div className="py-8 text-center font-mono text-xs text-[#657c84]">
            NO COMPLETED SESSIONS YET.
          </div>
        ) : (
          <div className="fui-osc-grid border border-[#3cc9e8]/18 p-3">
            <svg viewBox="0 0 640 130" className="h-32 w-full">
              {[25, 50, 75, 100].map((mark) => {
                const y = 110 - (mark / 100) * 95;
                return (
                  <g key={mark}>
                    <line
                      x1={28}
                      y1={y}
                      x2={628}
                      y2={y}
                      stroke="rgba(60,201,232,0.14)"
                      strokeDasharray="3 4"
                    />
                    <text
                      x={4}
                      y={y + 3}
                      fill="#5a727a"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {mark}%
                    </text>
                  </g>
                );
              })}

              {completed.map((s, idx) => {
                const pct =
                  s.totalQuestions > 0
                    ? Math.round((s.correctCount / s.totalQuestions) * 100)
                    : 0;
                const slotWidth = 590 / Math.max(1, completed.length);
                const barWidth = Math.min(28, slotWidth * 0.58);
                const x = 36 + idx * slotWidth + (slotWidth - barWidth) / 2;
                const h = Math.max(4, (pct / 100) * 95);
                const y = 110 - h;
                const fill =
                  pct >= 75
                    ? "#39e58c"
                    : pct >= 50
                      ? "#3cc9e8"
                      : "#ed6748";

                return (
                  <g key={s.id}>
                    <rect
                      x={x}
                      y={y}
                      width={barWidth}
                      height={h}
                      fill={fill}
                      fillOpacity={0.78}
                    />
                    <text
                      x={x + barWidth / 2}
                      y={124}
                      textAnchor="middle"
                      fill="#69828a"
                      fontSize="8.5"
                      fontFamily="monospace"
                    >
                      {s.sessionDate.slice(5)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        )}
      </section>

      {/* Historical Session Feed */}
      <section className="fui-zone p-4">
        <div className="mb-3 flex items-center justify-between font-mono text-[10px] tracking-[0.18em]">
          <span className="text-[#ddf4f9]">TRAINING SESSION LOG</span>
          <span className="text-[#789198]">{sessions.length} SESSIONS</span>
        </div>

        {isLoading ? (
          <div className="py-10 text-center font-mono text-xs text-[#657c84]">
            LOADING SESSIONS...
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {sessions.map((s) => {
              const pct =
                s.totalQuestions > 0
                  ? Math.round((s.correctCount / s.totalQuestions) * 100)
                  : 0;
              const isExpanded = expandedId === s.id;
              const hasQuestionDetails = s.questions.length > 0;

              return (
                <div
                  key={s.id}
                  className="border border-[#3cc9e8]/18 bg-[#080d12]/90 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs text-[#3cc9e8]">
                        {s.sessionDate}
                      </span>
                      <span className="font-sans text-sm font-medium text-[#e4f6fa]">
                        {s.label}
                      </span>
                      <span className="border border-[#3cc9e8]/22 px-1.5 py-0.5 font-mono text-[8px] tracking-[0.14em] text-[#708890]">
                        {s.generationSource.toUpperCase()}
                      </span>
                      <span className="border border-[#3cc9e8]/22 px-1.5 py-0.5 font-mono text-[8px] tracking-[0.14em] text-[#7ea3ae]">
                        {s.drillFormat === "mixed"
                          ? "3 MCQ + 1 WRITE"
                          : s.drillFormat === "write"
                            ? "4 WRITE"
                            : "4 MCQ"}
                      </span>
                    </div>

                    <div className="flex items-center gap-2.5">
                      {s.status === "completed" ? (
                        <span
                          className={`font-mono text-xs font-semibold ${
                            pct >= 75
                              ? "text-[#39e58c]"
                              : pct >= 50
                                ? "text-[#3cc9e8]"
                                : "text-[#ed6748]"
                          }`}
                        >
                          {s.correctCount}/{s.totalQuestions} ({pct}%)
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void onResumeSession(s.id)}
                          className="border border-[#ddf4f9]/60 px-2.5 py-0.5 font-mono text-[9px] tracking-[0.14em] text-[#ddf4f9] hover:bg-[#ddf4f9] hover:text-[#05080a]"
                        >
                          RESUME
                        </button>
                      )}

                      {hasQuestionDetails && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedId(isExpanded ? null : s.id)
                          }
                          className="border border-[#3cc9e8]/30 px-2 py-0.5 font-mono text-[9px] tracking-[0.14em] text-[#8ba5ad] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                        >
                          {isExpanded ? "HIDE Qs" : "INSPECT Qs"}
                        </button>
                      )}
                    </div>
                  </div>

                  {s.summaryNotes && (
                    <p className="mt-1.5 text-xs leading-relaxed text-[#8fa7af]">
                      {s.summaryNotes}
                    </p>
                  )}

                  {isExpanded && hasQuestionDetails && (
                    <div className="mt-3 flex flex-col gap-2 border-t border-[#3cc9e8]/15 pt-3">
                      {s.questions.map((q) => (
                        <div
                          key={q.id}
                          className={`border p-3 text-xs ${
                            q.isCorrect
                              ? "border-[#39e58c]/35 bg-[#071810]/80"
                              : q.answered
                                ? "border-[#ed6748]/35 bg-[#170c0b]/80"
                                : "border-[#3cc9e8]/15 bg-[#06090c]"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] tracking-[0.14em]">
                            <span className="text-[#ddf4f9]">
                              Q{q.questionIndex + 1} · {q.term}
                            </span>
                            <span className="text-[#6f8992]">
                              {DIMENSION_LABELS[q.dimension].toUpperCase()}
                            </span>
                            <span
                              className={
                                q.isCorrect
                                  ? "text-[#39e58c]"
                                  : q.answered
                                    ? "text-[#ed6748]"
                                    : "text-[#789198]"
                              }
                            >
                              {q.answered
                                ? q.questionFormat === "production"
                                  ? q.selectedKey === "IDK"
                                    ? "DON'T KNOW (0/100)"
                                    : `${(q.productionFeedback?.verdict ?? (q.isCorrect ? "pass" : "miss")).toUpperCase()} (${q.productionFeedback?.score ?? 0}/100)`
                                  : q.isCorrect
                                    ? `CORRECT (${q.selectedKey})`
                                    : q.selectedKey === "IDK"
                                      ? `DON'T KNOW (CORRECT ${q.correctKey})`
                                      : `MISSED (CHOSE ${q.selectedKey}, CORRECT ${q.correctKey})`
                                : "UNANSWERED"}
                            </span>
                          </div>
                          <p className="mt-1.5 text-[#c7dde3]">{q.prompt}</p>
                          {q.questionFormat === "production" && q.userResponse && (
                            <p className="mt-1.5 border-l-2 border-[#3cc9e8]/45 pl-2.5 text-[11px] italic text-[#d5eaf0]">
                              Your sentence: &ldquo;{q.userResponse}&rdquo;
                            </p>
                          )}
                          {q.questionFormat === "production" &&
                            q.productionFeedback?.polishedRewrite && (
                              <p className="mt-1 text-[11px] text-[#8ff5bd]">
                                Rewrite: &ldquo;{q.productionFeedback.polishedRewrite}&rdquo;
                              </p>
                            )}
                          {q.usageNote && (
                            <p className="mt-1 text-[11px] text-[#7fa0aa]">
                              {q.usageNote}
                            </p>
                          )}
                          {q.definitions && q.definitions.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t border-white/8 pt-2 text-[11px]">
                              {q.definitions.map((entry) => (
                                <span key={entry.term} className="text-[#9cb6be]">
                                  <strong className="font-sans text-[#ddf4f9]">
                                    {entry.term}
                                  </strong>
                                  {entry.partOfSpeech ? ` (${entry.partOfSpeech})` : ""}
                                  : {entry.definition}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
