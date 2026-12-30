"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DIMENSION_LABELS,
  type AnswerKey,
  type OptionKey,
  type QuizSessionView,
  type QuizSlot,
  type VocabOverview,
  type VocabWord,
  type WordPriority,
} from "@/lib/vocab/types";
import { MasteryMatrix } from "./MasteryMatrix";

interface DrillConsoleProps {
  overview: VocabOverview;
  session: QuizSessionView | null;
  words: VocabWord[];
  isLoadingWords: boolean;
  isStarting: boolean;
  onStartQuiz: (slot?: QuizSlot, targetWordId?: number) => Promise<void>;
  onLoadSession: (sessionId: number) => Promise<void>;
  onAbandonSession: (sessionId: number) => Promise<void>;
  onExitSession: () => void;
  onSessionUpdated: (
    session: QuizSessionView,
    overview: VocabOverview
  ) => void;
  onOpenMastery: () => void;
  onEnsureWordsLoaded: () => Promise<void>;
  onQuickSyncSheet?: () => Promise<void>;
  isSyncing?: boolean;
}

function formatPriorityBadge(priority: WordPriority): {
  label: string;
  cls: string;
} {
  switch (priority) {
    case "high":
      return {
        label: "HIGH PRIORITY",
        cls: "border-[#ed6748]/70 bg-[#ed6748]/14 text-[#ed6748]",
      };
    case "medium":
      return {
        label: "RECOVERED",
        cls: "border-[#3cc9e8]/55 bg-[#3cc9e8]/10 text-[#4bd0ec]",
      };
    case "low":
      return {
        label: "MASTERED",
        cls: "border-[#39e58c]/65 bg-[#39e58c]/14 text-[#8ff5bd]",
      };
    default:
      return {
        label: "UNTESTED",
        cls: "border-[#3cc9e8]/25 bg-transparent text-[#789198]",
      };
  }
}

export function DrillConsole({
  overview,
  session,
  words,
  isLoadingWords,
  isStarting,
  onStartQuiz,
  onLoadSession,
  onAbandonSession,
  onExitSession,
  onSessionUpdated,
  onOpenMastery,
  onEnsureWordsLoaded,
  onQuickSyncSheet,
  isSyncing,
}: DrillConsoleProps) {
  const [currentIdx, setCurrentIdx] = useState<number>(() => {
    if (!session) return 0;
    const firstUnanswered = session.questions.findIndex((q) => !q.answered);
    return firstUnanswered >= 0 ? firstUnanswered : 0;
  });
  const [showDebrief, setShowDebrief] = useState<boolean>(false);
  const [draftKey, setDraftKey] = useState<OptionKey | null>(null);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [tierDeltas, setTierDeltas] = useState<
    Record<number, { before: WordPriority; after: WordPriority }>
  >({});

  const activeQuestion = session?.questions[currentIdx] ?? null;
  const allAnswered =
    session !== null &&
    session.questions.length > 0 &&
    session.questions.every((q) => q.answered);

  const handleOpenDebrief = useCallback(() => {
    setShowDebrief(true);
    void onEnsureWordsLoaded();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [onEnsureWordsLoaded]);

  const submitChoice = useCallback(
    async (choice: AnswerKey) => {
      if (!session || !activeQuestion || activeQuestion.answered || isSubmitting) {
        return;
      }
      setIsSubmitting(true);
      setSubmitError(null);
      try {
        const res = await fetch(`/api/vocab/sessions/${session.id}/answer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            questionId: activeQuestion.id,
            selectedKey: choice,
            usedHint: showHint,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSubmitError(data.error || "Could not lock answer.");
          return;
        }
        setTierDeltas((prev) => ({
          ...prev,
          [activeQuestion.id]: {
            before: data.wordBefore as WordPriority,
            after: data.wordAfter as WordPriority,
          },
        }));
        onSessionUpdated(data.session, data.overview);
      } catch {
        setSubmitError("Network error submitting answer.");
      } finally {
        setIsSubmitting(false);
      }
    },
    [activeQuestion, isSubmitting, onSessionUpdated, session, showHint]
  );

  const handleLockAnswer = useCallback(async () => {
    if (!draftKey) return;
    await submitChoice(draftKey);
  }, [draftKey, submitChoice]);

  const handleForfeit = useCallback(async () => {
    await submitChoice("IDK");
  }, [submitChoice]);

  const handleAdvance = useCallback(() => {
    if (!session) return;
    if (currentIdx < session.questions.length - 1) {
      setCurrentIdx((prev) => prev + 1);
      setDraftKey(null);
      setShowHint(false);
      setSubmitError(null);
    }
  }, [currentIdx, session]);

  // Keyboard controls: 1-4 / A-D select, H toggles hint, F forfeits ("I don't know"), Enter locks/advances/finishes
  useEffect(() => {
    if (!session || !activeQuestion || showDebrief) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      const key = e.key.toUpperCase();
      if (!activeQuestion.answered) {
        if (key === "1" || key === "A") setDraftKey("A");
        else if (key === "2" || key === "B") setDraftKey("B");
        else if (key === "3" || key === "C") setDraftKey("C");
        else if (key === "4" || key === "D") setDraftKey("D");
        else if (key === "H") setShowHint((prev) => !prev);
        else if (key === "F") {
          e.preventDefault();
          void handleForfeit();
        } else if (key === "ENTER" && draftKey) {
          e.preventDefault();
          void handleLockAnswer();
        }
      } else if (key === "ENTER") {
        e.preventDefault();
        if (currentIdx < session.questions.length - 1) {
          handleAdvance();
        } else if (allAnswered) {
          handleOpenDebrief();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeQuestion,
    allAnswered,
    currentIdx,
    draftKey,
    handleAdvance,
    handleForfeit,
    handleLockAnswer,
    handleOpenDebrief,
    session,
    showDebrief,
  ]);

  const completedSlotsToday = overview.cadence.filter(
    (c) => c.status === "completed"
  ).length;

  // Compute performance breakdown metrics for the Session Debrief view
  const sessionPct =
    session && session.totalQuestions > 0
      ? Math.round((session.correctCount / session.totalQuestions) * 100)
      : 0;
  const errorBiasQs =
    session?.questions.filter((q) => q.selectionReason === "error_bias") ?? [];
  const discoveryQs =
    session?.questions.filter((q) => q.selectionReason !== "error_bias") ?? [];
  const hintsUsedCount =
    session?.questions.filter((q) => q.usedHint).length ?? 0;

  return (
    <div className="flex flex-col gap-4">
      {/* Top 3-Slot Daily Cadence Bar */}
      <section className="fui-zone p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 bg-[#3cc9e8]" />
            <span className="font-mono text-[10px] tracking-[0.2em] text-[#ddf4f9]">
              DAILY CADENCE // {overview.todayDate} (
              {overview.timezone.replace("America/", "")})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10px] tracking-[0.14em]">
            <span className="text-[#789198]">
              SLOTS{" "}
              <span className="chroma-teal font-semibold">
                {completedSlotsToday}/3
              </span>
            </span>
            <span className="text-[#3cc9e8]/30">|</span>
            <span className="text-[#789198]">
              STREAK{" "}
              <span className="chroma-white font-semibold">
                {overview.streakDays}D
              </span>
            </span>
            <span className="text-[#3cc9e8]/30">|</span>
            <span className="text-[#789198]">
              ACCURACY{" "}
              <span className="chroma-teal font-semibold">
                {overview.stats.overallAccuracy}%
              </span>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {overview.cadence.map((slot) => {
            const isActiveSession =
              session !== null && slot.sessionId === session.id;
            const isCompleted = slot.status === "completed";
            const isInProgress = slot.status === "in_progress";
            const isDue = slot.status === "due";

            return (
              <div
                key={slot.slot}
                className={`relative flex flex-col justify-between border p-3 transition-colors ${
                  isActiveSession
                    ? "border-[#3cc9e8] bg-[#3cc9e8]/10"
                    : isCompleted
                      ? "border-[#39e58c]/35 bg-[#07150f]/90"
                      : isDue
                        ? "border-[#ed6748]/50 bg-[#150e0e]/75"
                        : "border-[#3cc9e8]/15 bg-[#080c10]/85"
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.18em]">
                  <span className="text-[#789198]">{slot.scheduledTime} PT</span>
                  <span
                    className={
                      isCompleted
                        ? "text-[#39e58c]"
                        : isInProgress
                          ? "text-[#ddf4f9] animate-fui-pulse"
                          : isDue
                            ? "text-[#ed6748]"
                            : "text-[#556a75]"
                    }
                  >
                    {isCompleted
                      ? `DONE ${slot.score}`
                      : isInProgress
                        ? "IN PROGRESS"
                        : isDue
                          ? "DUE NOW"
                          : "UPCOMING"}
                  </span>
                </div>

                <div className="mt-2 flex items-end justify-between gap-2">
                  <div>
                    <div className="font-sans text-sm font-medium tracking-[0.08em] text-[#e4f6fa]">
                      {slot.label.toUpperCase()}
                    </div>
                    <div className="mt-0.5 font-mono text-[9px] text-[#5c727a]">
                      2 ERROR-BIAS · 2 DISCOVERY
                    </div>
                  </div>

                  {isCompleted && slot.sessionId ? (
                    <button
                      type="button"
                      onClick={() => void onLoadSession(slot.sessionId!)}
                      className="border border-[#39e58c]/50 px-2.5 py-1 font-mono text-[9px] tracking-[0.15em] text-[#39e58c] transition-colors hover:bg-[#39e58c] hover:text-[#040a07]"
                    >
                      REVIEW
                    </button>
                  ) : isInProgress && slot.sessionId ? (
                    <button
                      type="button"
                      onClick={() => void onLoadSession(slot.sessionId!)}
                      className="border border-[#ddf4f9]/70 bg-[#ddf4f9]/12 px-2.5 py-1 font-mono text-[9px] tracking-[0.15em] text-[#ddf4f9] transition-colors hover:bg-[#ddf4f9] hover:text-[#05080a]"
                    >
                      RESUME
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isStarting}
                      onClick={() => void onStartQuiz(slot.slot)}
                      className={`border px-2.5 py-1 font-mono text-[9px] tracking-[0.15em] transition-colors disabled:opacity-50 ${
                        isDue
                          ? "border-[#ed6748] bg-[#ed6748]/18 text-[#ff9379] hover:bg-[#ed6748] hover:text-[#05080a]"
                          : "border-[#3cc9e8]/45 text-[#3cc9e8] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                      }`}
                    >
                      {isStarting ? "GEN..." : "LAUNCH"}
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Bonus Ad-Hoc Drill Tile */}
          <div className="flex flex-col justify-between border border-[#3cc9e8]/22 bg-[#0a1015]/85 p-3">
            <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.18em]">
              <span className="text-[#789198]">ON DEMAND</span>
              <span className="text-[#3cc9e8]">
                {overview.bonusSessionsToday > 0
                  ? `${overview.bonusSessionsToday} BONUS TODAY`
                  : "UNLIMITED"}
              </span>
            </div>
            <div className="mt-2 flex items-end justify-between gap-2">
              <div>
                <div className="font-sans text-sm font-medium tracking-[0.08em] text-[#e4f6fa]">
                  BONUS DRILL
                </div>
                <div className="mt-0.5 font-mono text-[9px] text-[#5c727a]">
                  4Q ADAPTIVE SPARRING
                </div>
              </div>
              <button
                type="button"
                disabled={isStarting}
                onClick={() => void onStartQuiz("bonus")}
                className="border border-[#3cc9e8]/70 bg-[#3cc9e8]/12 px-2.5 py-1 font-mono text-[9px] tracking-[0.15em] text-[#ddf4f9] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
              >
                {isStarting ? "GEN..." : "+ NEW"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Main Drill Area: Standby Briefing | Session Debrief Page | Active Quiz Runner */}
      {!session ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
          <section className="fui-zone flex flex-col justify-between p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tracking-[0.2em] text-[#3cc9e8]">
                <span>SPARRING PROTOCOL // ACTIVE RECALL</span>
                <span className="text-[#3cc9e8]/40">·</span>
                <span className="text-[#789198]">
                  {overview.engine.geminiConfigured
                    ? `ENGINE: GEMINI HYBRID (${overview.engine.geminiModel})`
                    : `ENGINE: CURATED CACHE (${overview.stats.cachedQuestionsCount} Qs)`}
                </span>
              </div>

              <h1 className="chroma-white mt-3 font-sans text-2xl font-medium tracking-[0.08em] sm:text-3xl">
                READY FOR LEXICAL DRILL
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#9eb5bc]">
                Every 4-question drill applies your exact training rules: 2
                spaced error-bias items targeting active misses and recovered
                words, plus 2 discovery items sampled broadly across all{" "}
                {overview.stats.totalWords} vocabulary words &amp;
                idioms/aphorisms. Answers remain locked until you commit.
              </p>

              <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="border border-[#3cc9e8]/18 bg-[#070b0f]/90 p-3">
                  <div className="font-mono text-[9px] tracking-[0.18em] text-[#3cc9e8]">
                    DIMENSION 01
                  </div>
                  <div className="mt-1 font-sans text-sm font-medium text-[#ddf4f9]">
                    Nuanced Context
                  </div>
                  <p className="mt-1 text-xs text-[#6d848c]">
                    Sentence completion tuned for exact semantic &amp; tonal
                    precision.
                  </p>
                </div>
                <div className="border border-[#3cc9e8]/18 bg-[#070b0f]/90 p-3">
                  <div className="font-mono text-[9px] tracking-[0.18em] text-[#3cc9e8]">
                    DIMENSION 02
                  </div>
                  <div className="mt-1 font-sans text-sm font-medium text-[#ddf4f9]">
                    Analogies
                  </div>
                  <p className="mt-1 text-xs text-[#6d848c]">
                    Logical &amp; conceptual relationship matching across
                    registers.
                  </p>
                </div>
                <div className="border border-[#3cc9e8]/18 bg-[#070b0f]/90 p-3">
                  <div className="font-mono text-[9px] tracking-[0.18em] text-[#ed6748]">
                    DIMENSION 03
                  </div>
                  <div className="mt-1 font-sans text-sm font-medium text-[#ddf4f9]">
                    Subtle Distractors
                  </div>
                  <p className="mt-1 text-xs text-[#6d848c]">
                    Separating target terms from closest near-synonyms &amp;
                    lookalikes.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#3cc9e8]/15 pt-4">
              <button
                type="button"
                disabled={isStarting}
                onClick={() => void onStartQuiz(overview.recommendedSlot)}
                className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/18 px-5 py-2.5 font-mono text-xs font-semibold tracking-[0.18em] text-[#ddf4f9] transition-all hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
              >
                {isStarting
                  ? "GENERATING 4-QUESTION DRILL..."
                  : `LAUNCH ${overview.recommendedSlot.toUpperCase()} DRILL (4Q)`}
              </button>

              {overview.activeSessionId && (
                <button
                  type="button"
                  onClick={() => void onLoadSession(overview.activeSessionId!)}
                  className="border border-[#ddf4f9]/55 px-4 py-2.5 font-mono text-xs tracking-[0.16em] text-[#ddf4f9] transition-colors hover:bg-[#ddf4f9]/15"
                >
                  RESUME ACTIVE SESSION #{overview.activeSessionId}
                </button>
              )}

              <button
                type="button"
                onClick={onOpenMastery}
                className="border border-[#3cc9e8]/28 px-4 py-2.5 font-mono text-xs tracking-[0.16em] text-[#8ba6ae] transition-colors hover:border-[#3cc9e8]/60 hover:text-[#ddf4f9]"
              >
                INSPECT MASTERY MATRIX
              </button>
            </div>
          </section>

          {/* Right: Active Miss Priority Queue */}
          <aside className="fui-zone flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between font-mono text-[9px] tracking-[0.2em]">
                <span className="text-[#ed6748]">ERROR-BIAS QUEUE</span>
                <span className="text-[#789198]">
                  {overview.highPriorityWords.length} ACTIVE
                </span>
              </div>

              {overview.highPriorityWords.length === 0 ? (
                <div className="mt-4 border border-[#39e58c]/28 bg-[#07150f] p-3 text-xs text-[#9ce5bc]">
                  Zero active misses — next drill will reinforce medium
                  recovered words and explore fresh backlog entries.
                </div>
              ) : (
                <div className="mt-3 flex flex-col gap-2.5">
                  {overview.highPriorityWords.slice(0, 6).map((w) => (
                    <div
                      key={w.id}
                      className="border border-[#ed6748]/35 bg-[#120b0b]/75 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-sans text-base font-medium text-[#ffe4dd]">
                          {w.term}
                        </span>
                        <span className="font-mono text-[10px] text-[#ed6748]">
                          {w.correct}/{w.attempts}
                        </span>
                      </div>
                      {w.lastDistractor && (
                        <div className="mt-1 font-mono text-[10px] text-[#9b7a73]">
                          LAST CONFUSED WITH: &ldquo;{w.lastDistractor}&rdquo;
                        </div>
                      )}
                      <div className="mt-2 flex items-center justify-between">
                        <span className="font-mono text-[9px] text-[#6d7f86]">
                          LAST: {w.lastTestedAt ?? "—"}
                        </span>
                        <button
                          type="button"
                          disabled={isStarting}
                          onClick={() => void onStartQuiz("bonus", w.id)}
                          className="border border-[#ed6748]/55 px-2 py-0.5 font-mono text-[9px] tracking-[0.14em] text-[#ed6748] hover:bg-[#ed6748] hover:text-[#05080a] disabled:opacity-50"
                        >
                          DRILL NOW
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-[#3cc9e8]/15 pt-3 font-mono text-[10px] text-[#6c828a]">
              <div className="flex justify-between">
                <span>LEXICON COVERAGE</span>
                <span className="text-[#ddf4f9]">
                  {overview.stats.testedWords} / {overview.stats.totalWords}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full bg-[#172027]">
                <div
                  className="h-full bg-[#3cc9e8] transition-all"
                  style={{
                    width: `${Math.max(
                      2,
                      Math.round(
                        (overview.stats.testedWords /
                          Math.max(1, overview.stats.totalWords)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[9px]">
                <span>{overview.stats.vocabWordsCount} WORDS</span>
                <span>{overview.stats.idiomsCount} IDIOMS &amp; QUOTES</span>
              </div>
            </div>
          </aside>
        </div>
      ) : showDebrief && allAnswered ? (
        /* Dedicated Session Debrief Page: Performance Report + Embedded Mastery Matrix */
        <div className="flex flex-col gap-5">
          <section className="fui-zone p-5 sm:p-6">
            {/* Debrief Header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3cc9e8]/18 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tracking-[0.2em]">
                  <span className="fui-white-pill px-2 py-0.5 text-[9px] font-semibold">
                    SESSION DEBRIEF
                  </span>
                  <span className="text-[#ddf4f9]">
                    {session.label.toUpperCase()}
                  </span>
                  <span className="text-[#3cc9e8]/40">|</span>
                  <span className="text-[#789198]">{session.sessionDate}</span>
                  <span className="text-[#3cc9e8]/40">|</span>
                  <span className="text-[#3cc9e8]">
                    {session.generationSource.toUpperCase()}
                  </span>
                </div>
                <h1 className="chroma-white mt-2 font-sans text-2xl font-medium tracking-[0.06em]">
                  PERFORMANCE REPORT
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDebrief(false)}
                  className="border border-[#3cc9e8]/35 px-3 py-1.5 font-mono text-[10px] tracking-[0.14em] text-[#8ba5ad] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                >
                  ← REVIEW QUESTIONS
                </button>
                <button
                  type="button"
                  onClick={onExitSession}
                  className="border border-[#3cc9e8]/25 px-3 py-1.5 font-mono text-[10px] tracking-[0.14em] text-[#789198] hover:border-[#3cc9e8]/60 hover:text-[#ddf4f9]"
                >
                  DRILL STANDBY
                </button>
              </div>
            </div>

            {/* Score Banner & Segment Bar */}
            <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
              <div
                className={`flex flex-col justify-between border p-5 ${
                  sessionPct >= 75
                    ? "border-[#39e58c]/55 bg-[#071a11]/90"
                    : sessionPct >= 50
                      ? "border-[#3cc9e8]/45 bg-[#08151d]/90"
                      : "border-[#ed6748]/55 bg-[#1b0d0c]/90"
                }`}
              >
                <div className="font-mono text-[10px] tracking-[0.2em] text-[#7f9aa3]">
                  DRILL SCORE
                </div>
                <div className="my-2 flex items-baseline gap-3">
                  <span
                    className={`font-sans text-5xl font-light tracking-[0.06em] ${
                      sessionPct >= 75
                        ? "chroma-green"
                        : sessionPct >= 50
                          ? "chroma-teal"
                          : "chroma-red"
                    }`}
                  >
                    {session.correctCount}/{session.totalQuestions}
                  </span>
                  <span
                    className={`font-mono text-lg font-semibold ${
                      sessionPct >= 75
                        ? "text-[#39e58c]"
                        : sessionPct >= 50
                          ? "text-[#4bd0ec]"
                          : "text-[#ed6748]"
                    }`}
                  >
                    {sessionPct}%
                  </span>
                </div>

                {/* Per-question neon green / coral segment bar */}
                <div className="mt-2 grid grid-cols-4 gap-1.5">
                  {session.questions.map((q) => (
                    <span
                      key={q.id}
                      className={`h-2 ${
                        q.isCorrect ? "bg-[#39e58c]" : "bg-[#ed6748]"
                      }`}
                      title={`Q${q.questionIndex + 1}: ${q.term} — ${q.isCorrect ? "Correct" : "Missed"}`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-4">
                {/* Breakdown KPIs */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="border border-[#3cc9e8]/20 bg-[#070b0f]/90 p-3">
                    <div className="font-mono text-[9px] tracking-[0.16em] text-[#ed6748]">
                      ERROR-BIAS SLOTS
                    </div>
                    <div className="mt-1 font-mono text-xl text-[#e4f6fa]">
                      {errorBiasQs.filter((q) => q.isCorrect).length}/
                      {errorBiasQs.length}
                    </div>
                    <div className="font-mono text-[9px] text-[#607780]">
                      RECOVERY RATE
                    </div>
                  </div>

                  <div className="border border-[#3cc9e8]/20 bg-[#070b0f]/90 p-3">
                    <div className="font-mono text-[9px] tracking-[0.16em] text-[#3cc9e8]">
                      DISCOVERY SLOTS
                    </div>
                    <div className="mt-1 font-mono text-xl text-[#e4f6fa]">
                      {discoveryQs.filter((q) => q.isCorrect).length}/
                      {discoveryQs.length}
                    </div>
                    <div className="font-mono text-[9px] text-[#607780]">
                      FRESH / STALE
                    </div>
                  </div>

                  <div className="border border-[#3cc9e8]/20 bg-[#070b0f]/90 p-3">
                    <div className="font-mono text-[9px] tracking-[0.16em] text-[#789198]">
                      HINTS USED
                    </div>
                    <div className="mt-1 font-mono text-xl text-[#e4f6fa]">
                      {hintsUsedCount}/{session.totalQuestions}
                    </div>
                    <div className="font-mono text-[9px] text-[#607780]">
                      {hintsUsedCount === 0 ? "NO-AID CLEAN" : "ASSISTED"}
                    </div>
                  </div>

                  <div className="border border-[#3cc9e8]/20 bg-[#070b0f]/90 p-3">
                    <div className="font-mono text-[9px] tracking-[0.16em] text-[#39e58c]">
                      ALL-TIME ACC
                    </div>
                    <div className="mt-1 font-mono text-xl text-[#39e58c]">
                      {overview.stats.overallAccuracy}%
                    </div>
                    <div className="font-mono text-[9px] text-[#607780]">
                      {overview.stats.totalCorrect}/{overview.stats.totalAttempts}{" "}
                      TOTAL
                    </div>
                  </div>
                </div>

                {/* Action Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#3cc9e8]/15 pt-3">
                  <p className="text-xs text-[#9cb4bc]">
                    {session.summaryNotes}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isStarting}
                      onClick={() => void onStartQuiz("bonus")}
                      className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/18 px-4 py-2 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
                    >
                      {isStarting ? "GENERATING..." : "RUN ANOTHER DRILL"}
                    </button>

                    {overview.engine.driveConnected && onQuickSyncSheet && (
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void onQuickSyncSheet()}
                        className="border border-[#39e58c]/60 bg-[#39e58c]/12 px-3.5 py-2 font-mono text-[10px] tracking-[0.14em] text-[#8ff5bd] hover:bg-[#39e58c] hover:text-[#040a07] disabled:opacity-50"
                      >
                        {isSyncing ? "SYNCING..." : "PUSH TO GOOGLE SHEET"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Per-Question Debrief Cards */}
            <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
              {session.questions.map((q) => {
                const chosenOpt = q.options.find(
                  (o) => o.key === q.selectedKey
                );
                const correctOpt = q.options.find((o) => o.isCorrect);
                const delta = tierDeltas[q.id];

                return (
                  <div
                    key={q.id}
                    className={`flex flex-col justify-between border p-4 ${
                      q.isCorrect
                        ? "border-[#39e58c]/45 bg-[#071810]/85"
                        : "border-[#ed6748]/45 bg-[#190c0b]/85"
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`flex h-5 w-5 items-center justify-center font-mono text-[10px] font-bold ${
                              q.isCorrect
                                ? "bg-[#39e58c] text-[#040a07]"
                                : "bg-[#ed6748] text-[#05080a]"
                            }`}
                          >
                            {q.questionIndex + 1}
                          </span>
                          <span className="font-sans text-base font-medium text-[#e8f6fa]">
                            {q.term}
                          </span>
                        </div>
                        <span
                          className={`font-mono text-[10px] font-semibold tracking-[0.14em] ${
                            q.isCorrect ? "text-[#39e58c]" : "text-[#ed6748]"
                          }`}
                        >
                          {q.isCorrect ? "CORRECT" : "MISSED"}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[9px] tracking-[0.12em]">
                        <span className="border border-[#3cc9e8]/30 px-1.5 py-0.5 text-[#7ea3ae]">
                          {DIMENSION_LABELS[q.dimension].toUpperCase()}
                        </span>
                        <span
                          className={`border px-1.5 py-0.5 ${
                            q.selectionReason === "error_bias"
                              ? "border-[#ed6748]/45 text-[#ff9379]"
                              : "border-[#3cc9e8]/25 text-[#789198]"
                          }`}
                        >
                          {q.selectionReason === "error_bias"
                            ? "ERROR BIAS"
                            : q.selectionReason === "targeted"
                              ? "TARGETED"
                              : "DISCOVERY"}
                        </span>
                        {q.usedHint && (
                          <span className="border border-[#ddf4f9]/30 px-1.5 py-0.5 text-[#a9c4cc]">
                            HINT USED
                          </span>
                        )}
                      </div>

                      {!q.isCorrect && correctOpt && (
                        <div className="mt-2.5 space-y-1 font-mono text-[10px]">
                          <div className="text-[#ff9d86]">
                            {q.selectedKey === "IDK"
                              ? "RESPONSE: DON'T KNOW (FORCED FAIL)"
                              : chosenOpt
                                ? `YOU CHOSE (${q.selectedKey}): ${chosenOpt.text}`
                                : `YOU CHOSE (${q.selectedKey})`}
                          </div>
                          <div className="text-[#4bd0ec]">
                            CORRECT ({q.correctKey}): {correctOpt.text}
                          </div>
                        </div>
                      )}

                      {q.usageNote && (
                        <p className="mt-2 text-xs leading-relaxed text-[#a8c2ca]">
                          {q.usageNote}
                        </p>
                      )}

                      {q.definitions && q.definitions.length > 0 && (
                        <div className="mt-2.5 space-y-1 border-t border-white/8 pt-2">
                          {q.definitions.map((entry) => (
                            <div key={entry.term} className="text-[11px] leading-snug">
                              <span className="font-sans font-semibold text-[#ddf4f9]">
                                {entry.term}
                              </span>
                              {entry.partOfSpeech && (
                                <span className="ml-1 font-mono text-[9px] italic text-[#6d8a93]">
                                  ({entry.partOfSpeech})
                                </span>
                              )}
                              <span className="text-[#8ba6ae]">
                                : {entry.definition}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2.5">
                      {delta ? (
                        <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.12em]">
                          <span
                            className={`border px-1.5 py-0.5 ${
                              formatPriorityBadge(delta.before).cls
                            }`}
                          >
                            {formatPriorityBadge(delta.before).label}
                          </span>
                          <span className="text-[#789198]">→</span>
                          <span
                            className={`border px-1.5 py-0.5 ${
                              formatPriorityBadge(delta.after).cls
                            }`}
                          >
                            {formatPriorityBadge(delta.after).label}
                          </span>
                        </div>
                      ) : (
                        <span className="font-mono text-[9px] text-[#607780]">
                          RECORDED TO MASTERY MATRIX
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setCurrentIdx(q.questionIndex);
                          setShowDebrief(false);
                        }}
                        className="font-mono text-[9px] tracking-[0.14em] text-[#7ca2ae] hover:text-[#ddf4f9]"
                      >
                        FULL EXPLANATION →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Embedded Mastery Matrix directly on the Session Debrief Page */}
          <div>
            <div className="mb-2 flex items-center gap-2 font-mono text-[10px] tracking-[0.2em] text-[#3cc9e8]">
              <span className="h-2 w-2 bg-[#39e58c]" />
              <span>UPDATED MASTERY MATRIX</span>
            </div>
            <MasteryMatrix
              overview={overview}
              words={words}
              isLoading={isLoadingWords}
              isStartingQuiz={isStarting}
              onDrillWord={(wordId) => onStartQuiz("bonus", wordId)}
            />
          </div>
        </div>
      ) : (
        /* Active Quiz Runner */
        <section className="fui-zone p-5 sm:p-6">
          {/* Session Header & Question Pips */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3cc9e8]/18 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tracking-[0.18em]">
                <span className="fui-white-pill px-2 py-0.5 text-[9px] font-semibold">
                  {session.label.toUpperCase()}
                </span>
                <span className="text-[#789198]">{session.sessionDate}</span>
                <span className="text-[#3cc9e8]/40">|</span>
                <span className="text-[#3cc9e8]">
                  SOURCE: {session.generationSource.toUpperCase()}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {session.questions.map((q, idx) => {
                const isCurrent = idx === currentIdx;
                let pipStyle = "border-[#3cc9e8]/30 text-[#6e858d]";
                if (q.answered) {
                  pipStyle = q.isCorrect
                    ? "border-[#39e58c] bg-[#39e58c]/20 text-[#9ff7c8]"
                    : "border-[#ed6748] bg-[#ed6748]/20 text-[#ff9d86]";
                } else if (isCurrent) {
                  pipStyle = "border-[#ddf4f9] bg-[#ddf4f9]/15 text-[#ddf4f9]";
                }
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIdx(idx);
                      setDraftKey(null);
                      setShowHint(false);
                      setSubmitError(null);
                    }}
                    className={`flex h-7 w-9 items-center justify-center border font-mono text-[10px] transition-all ${pipStyle} ${
                      isCurrent ? "ring-1 ring-[#ddf4f9]/70" : ""
                    }`}
                  >
                    Q{idx + 1}
                  </button>
                );
              })}

              {allAnswered && (
                <button
                  type="button"
                  onClick={handleOpenDebrief}
                  className="ml-1 border border-[#3cc9e8]/75 bg-[#3cc9e8]/15 px-2.5 py-1 font-mono text-[9px] font-semibold tracking-[0.14em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                >
                  FINISH
                </button>
              )}

              {session.status === "in_progress" && (
                <button
                  type="button"
                  onClick={() => void onAbandonSession(session.id)}
                  className="ml-2 border border-[#ed6748]/30 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#9b746c] hover:border-[#ed6748] hover:text-[#ed6748]"
                  title="Discard this unfinished session"
                >
                  ABORT
                </button>
              )}
            </div>
          </div>

          {activeQuestion && (
            <div className="mt-5">
              {/* Metadata Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] tracking-[0.16em]">
                  <span className="border border-[#3cc9e8]/45 bg-[#3cc9e8]/10 px-2 py-0.5 text-[#4bd0ec]">
                    {DIMENSION_LABELS[activeQuestion.dimension].toUpperCase()}
                  </span>
                  <span
                    className={`border px-2 py-0.5 ${
                      activeQuestion.selectionReason === "error_bias"
                        ? "border-[#ed6748]/60 bg-[#ed6748]/14 text-[#ed6748]"
                        : activeQuestion.selectionReason === "targeted"
                          ? "border-[#ddf4f9]/60 bg-[#ddf4f9]/12 text-[#ddf4f9]"
                          : "border-[#3cc9e8]/30 text-[#7fa2ad]"
                    }`}
                  >
                    {activeQuestion.selectionReason === "error_bias"
                      ? "ERROR BIAS"
                      : activeQuestion.selectionReason === "targeted"
                        ? "TARGETED"
                        : "DISCOVERY"}
                  </span>
                  <span className="border border-[#3cc9e8]/20 px-2 py-0.5 text-[#6b838b]">
                    {activeQuestion.kind === "idiom"
                      ? "IDIOM / APHORISM"
                      : "VOCABULARY"}
                  </span>
                </div>

                <span className="font-mono text-[10px] tracking-[0.16em] text-[#5e747c]">
                  KEYS: [1–4] SELECT · [H] HINT · [F] DON&apos;T KNOW · [ENTER] LOCK
                </span>
              </div>

              {/* Prompt */}
              <div className="mt-4 border-l-2 border-[#3cc9e8]/70 bg-[#070b0f]/85 px-4 py-4 sm:px-5">
                <p className="font-sans text-base leading-relaxed text-[#e8f6fa] sm:text-lg">
                  {activeQuestion.prompt}
                </p>
              </div>

              {/* Optional Progressive Hint */}
              <div className="mt-3">
                {!showHint && !activeQuestion.answered ? (
                  <button
                    type="button"
                    onClick={() => setShowHint(true)}
                    className="font-mono text-[10px] tracking-[0.16em] text-[#6d868f] underline decoration-[#3cc9e8]/40 underline-offset-4 hover:text-[#3cc9e8]"
                  >
                    + REQUEST HINT [H]
                  </button>
                ) : (
                  <div className="border border-[#3cc9e8]/25 bg-[#0a131a]/80 px-3.5 py-2.5 text-xs text-[#a9c7d0]">
                    <span className="mr-2 font-mono text-[10px] tracking-[0.16em] text-[#3cc9e8]">
                      HINT //
                    </span>
                    {activeQuestion.hint}
                  </div>
                )}
              </div>

              {/* 4 Choice Cards */}
              <div className="mt-4 grid grid-cols-1 gap-2.5">
                {activeQuestion.options.map((opt) => {
                  const isSelectedDraft =
                    !activeQuestion.answered && draftKey === opt.key;
                  const isChosenFinal =
                    activeQuestion.answered &&
                    activeQuestion.selectedKey === opt.key;
                  const isCorrectOpt =
                    activeQuestion.answered && opt.isCorrect === true;

                  let cardCls =
                    "border-[#3cc9e8]/20 bg-[#090e13]/90 hover:border-[#3cc9e8]/60 hover:bg-[#0e1720]/90";
                  let keyCls = "border-[#3cc9e8]/35 text-[#7ca2ae]";

                  if (isSelectedDraft) {
                    cardCls =
                      "border-[#3cc9e8] bg-[#3cc9e8]/14 shadow-[0_0_18px_rgba(60,201,232,0.14)]";
                    keyCls = "border-[#3cc9e8] bg-[#3cc9e8] text-[#05080a]";
                  } else if (activeQuestion.answered) {
                    if (isCorrectOpt) {
                      if (activeQuestion.isCorrect) {
                        cardCls =
                          "border-[#39e58c] bg-[#071d13]/90 shadow-[0_0_18px_rgba(57,229,140,0.14)]";
                        keyCls = "border-[#39e58c] bg-[#39e58c] text-[#040a07]";
                      } else {
                        cardCls =
                          "border-[#3cc9e8] bg-[#0a1e26]/90 shadow-[0_0_18px_rgba(60,201,232,0.14)]";
                        keyCls = "border-[#3cc9e8] bg-[#3cc9e8] text-[#05080a]";
                      }
                    } else if (isChosenFinal && !isCorrectOpt) {
                      cardCls = "border-[#ed6748] bg-[#210f0d]/90";
                      keyCls = "border-[#ed6748] bg-[#ed6748] text-[#05080a]";
                    } else {
                      cardCls = "border-[#3cc9e8]/14 bg-[#070a0e]/75 opacity-85";
                      keyCls = "border-[#3cc9e8]/20 text-[#5a7078]";
                    }
                  }

                  return (
                    <button
                      key={opt.key}
                      type="button"
                      disabled={activeQuestion.answered || isSubmitting}
                      onClick={() => setDraftKey(opt.key)}
                      className={`group flex flex-col border p-3.5 text-left transition-all disabled:cursor-default ${cardCls}`}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border font-mono text-xs font-semibold ${keyCls}`}
                        >
                          {opt.key}
                        </span>
                        <div className="flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-sans text-sm font-medium text-[#e4f6fa] sm:text-base">
                              {opt.text}
                            </span>
                            {activeQuestion.answered && isCorrectOpt && (
                              <span
                                className={`font-mono text-[10px] font-semibold tracking-[0.16em] ${
                                  activeQuestion.isCorrect
                                    ? "text-[#39e58c]"
                                    : "text-[#3cc9e8]"
                                }`}
                              >
                                CORRECT ANSWER
                              </span>
                            )}
                            {activeQuestion.answered &&
                              isChosenFinal &&
                              !isCorrectOpt && (
                                <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ed6748]">
                                  YOUR CHOICE
                                </span>
                              )}
                          </div>

                          {/* Option-by-option debrief revealed ONLY after locking */}
                          {activeQuestion.answered && opt.explanation && (
                            <p className="mt-2 border-t border-white/8 pt-2 text-xs leading-relaxed text-[#a8c2ca]">
                              {opt.explanation}
                            </p>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {submitError && (
                <div className="mt-3 border border-[#ed6748]/60 bg-[#ed6748]/12 px-3 py-2 font-mono text-xs text-[#ff9d86]">
                  {submitError}
                </div>
              )}

              {/* Post-answer Usage Note & Mastery Delta */}
              {activeQuestion.answered && (
                <div
                  className={`mt-4 border p-4 ${
                    activeQuestion.isCorrect
                      ? "border-[#39e58c]/60 bg-[#071a11]/90"
                      : "border-[#ed6748]/55 bg-[#1b0e0d]/85"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`font-mono text-xs font-semibold tracking-[0.18em] ${
                          activeQuestion.isCorrect
                            ? "chroma-green"
                            : "chroma-red"
                        }`}
                      >
                        {activeQuestion.isCorrect
                          ? "VERDICT // CORRECT"
                          : activeQuestion.selectedKey === "IDK"
                            ? "VERDICT // DON'T KNOW — FLAGGED FOR ERROR BIAS"
                            : "VERDICT // INCORRECT — FLAGGED FOR ERROR BIAS"}
                      </span>
                      <span className="font-mono text-[10px] text-[#8ba5ad]">
                        TARGET: {activeQuestion.term}
                      </span>
                    </div>

                    {tierDeltas[activeQuestion.id] && (
                      <div className="flex items-center gap-1.5 font-mono text-[9px] tracking-[0.14em]">
                        <span
                          className={`border px-1.5 py-0.5 ${
                            formatPriorityBadge(
                              tierDeltas[activeQuestion.id].before
                            ).cls
                          }`}
                        >
                          {
                            formatPriorityBadge(
                              tierDeltas[activeQuestion.id].before
                            ).label
                          }
                        </span>
                        <span className="text-[#789198]">→</span>
                        <span
                          className={`border px-1.5 py-0.5 ${
                            formatPriorityBadge(
                              tierDeltas[activeQuestion.id].after
                            ).cls
                          }`}
                        >
                          {
                            formatPriorityBadge(
                              tierDeltas[activeQuestion.id].after
                            ).label
                          }
                        </span>
                      </div>
                    )}
                  </div>

                  {activeQuestion.usageNote && (
                    <p className="mt-2 text-xs leading-relaxed text-[#a8c2ca]">
                      <span className="mr-1.5 font-mono text-[10px] tracking-[0.12em] text-[#7fa4b0]">
                        DISTINCTION NOTE:
                      </span>
                      {activeQuestion.usageNote}
                    </p>
                  )}

                  {activeQuestion.definitions &&
                    activeQuestion.definitions.length > 0 && (
                      <div className="mt-3 border-t border-white/10 pt-3">
                        <div className="mb-2 font-mono text-[9px] tracking-[0.18em] text-[#7fa4b0]">
                          VOCABULARY DEFINITIONS
                        </div>
                        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {activeQuestion.definitions.map((entry) => (
                            <div
                              key={entry.term}
                              className="border border-[#3cc9e8]/18 bg-[#060a0e]/85 px-3 py-2"
                            >
                              <dt className="flex items-baseline gap-2">
                                <span className="font-sans text-xs font-semibold text-[#e8f6fa]">
                                  {entry.term}
                                </span>
                                {entry.partOfSpeech && (
                                  <span className="font-mono text-[9px] italic text-[#6d8a93]">
                                    {entry.partOfSpeech}
                                  </span>
                                )}
                              </dt>
                              <dd className="mt-0.5 text-xs leading-snug text-[#a8c2ca]">
                                {entry.definition}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    )}
                </div>
              )}

              {/* Footer Action Controls */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#3cc9e8]/15 pt-4">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={currentIdx === 0}
                    onClick={() => {
                      setCurrentIdx((p) => Math.max(0, p - 1));
                      setDraftKey(null);
                      setShowHint(false);
                    }}
                    className="border border-[#3cc9e8]/25 px-3 py-1.5 font-mono text-[10px] tracking-[0.14em] text-[#8ba5ad] hover:border-[#3cc9e8]/60 hover:text-[#ddf4f9] disabled:opacity-35"
                  >
                    ← PREV
                  </button>
                  <span className="font-mono text-[10px] text-[#6a8189]">
                    QUESTION {currentIdx + 1} / {session.questions.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {!activeQuestion.answered ? (
                    <>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => void handleForfeit()}
                        className="border border-[#ed6748]/60 bg-[#ed6748]/10 px-4 py-2 font-mono text-xs font-semibold tracking-[0.16em] text-[#ff9d86] transition-all hover:bg-[#ed6748] hover:text-[#05080a] disabled:opacity-40"
                        title="Skip guessing and mark this word as missed so it returns in your error-bias queue"
                      >
                        {isSubmitting ? "GRADING..." : "DON'T KNOW [F]"}
                      </button>
                      <button
                        type="button"
                        disabled={!draftKey || isSubmitting}
                        onClick={() => void handleLockAnswer()}
                        className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/20 px-5 py-2 font-mono text-xs font-semibold tracking-[0.18em] text-[#ddf4f9] transition-all hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:border-[#3cc9e8]/25 disabled:bg-transparent disabled:text-[#4c636b]"
                      >
                        {isSubmitting
                          ? "GRADING..."
                          : draftKey
                            ? `LOCK ANSWER (${draftKey}) [ENTER]`
                            : "SELECT AN OPTION"}
                      </button>
                    </>
                  ) : currentIdx < session.questions.length - 1 ? (
                    <button
                      type="button"
                      onClick={handleAdvance}
                      className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/20 px-5 py-2 font-mono text-xs font-semibold tracking-[0.18em] text-[#ddf4f9] transition-all hover:bg-[#3cc9e8] hover:text-[#05080a]"
                    >
                      NEXT QUESTION → [ENTER]
                    </button>
                  ) : allAnswered ? (
                    <button
                      type="button"
                      onClick={handleOpenDebrief}
                      className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/20 px-6 py-2 font-mono text-xs font-semibold tracking-[0.18em] text-[#ddf4f9] shadow-[0_0_20px_rgba(60,201,232,0.2)] transition-all hover:bg-[#3cc9e8] hover:text-[#05080a]"
                    >
                      FINISH [ENTER]
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
