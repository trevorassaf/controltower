"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import type {
  DrillFormat,
  QuizSessionView,
  QuizSlot,
  ScheduledQuizSlot,
  VocabOverview,
  VocabWord,
} from "@/lib/vocab/types";
import { AddWordModal } from "./AddWordModal";
import { DrillConsole } from "./DrillConsole";
import { LexiconManager } from "./LexiconManager";
import { MasteryMatrix } from "./MasteryMatrix";
import { SessionLog } from "./SessionLog";

type VocabTabId = "drill" | "mastery" | "sessions" | "lexicon";

interface VocabWorkspaceProps {
  user: SessionUser;
  initialOverview: VocabOverview;
  driveConnectedJustNow?: boolean;
  autoLaunchSlot?: ScheduledQuizSlot;
}

const VOCAB_TABS: Array<{ id: VocabTabId; label: string; accent?: "red" }> = [
  { id: "drill", label: "DRILL CONSOLE" },
  { id: "mastery", label: "MASTERY MATRIX" },
  { id: "sessions", label: "SESSION LOG" },
  { id: "lexicon", label: "LEXICON & SYNC", accent: "red" },
];

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function VocabWorkspace({
  user,
  initialOverview,
  driveConnectedJustNow = false,
  autoLaunchSlot,
}: VocabWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<VocabTabId>(
    driveConnectedJustNow ? "lexicon" : "drill"
  );
  const [lexiconClarityOnly, setLexiconClarityOnly] = useState<boolean>(false);
  const [drillFormat, setDrillFormat] = useState<DrillFormat>("mixed");
  const [addModalOpen, setAddModalOpen] = useState<boolean>(false);
  const [addModalMode, setAddModalMode] = useState<"single" | "bulk">("single");
  const [overview, setOverview] = useState<VocabOverview>(initialOverview);
  const [session, setSession] = useState<QuizSessionView | null>(null);
  const [words, setWords] = useState<VocabWord[]>([]);
  const [sessions, setSessions] = useState<QuizSessionView[]>([]);
  const [isLoadingWords, setIsLoadingWords] = useState<boolean>(false);
  const [isLoadingSessions, setIsLoadingSessions] = useState<boolean>(false);
  const shouldAutoLaunch = Boolean(
    autoLaunchSlot &&
      initialOverview.cadence.find((c) => c.slot === autoLaunchSlot)?.status !==
        "completed"
  );
  const [isStarting, setIsStarting] = useState<boolean>(shouldAutoLaunch);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(
    driveConnectedJustNow
      ? "Google Drive & Sheets connected. You can now run Pull, Push, or Full Two-Way Sync."
      : null
  );
  const [syncError, setSyncError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>("--:--:-- PT");

  useEffect(() => {
    const updateClock = () => {
      const formatted = new Intl.DateTimeFormat("en-US", {
        timeZone: overview.timezone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());
      setClockText(`${formatted} PT`);
    };
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [overview.timezone]);

  useEffect(() => {
    if (!driveConnectedJustNow) return;
    window.history.replaceState({}, "", "/vocab");
    let active = true;
    fetch("/api/vocab/words", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { words: VocabWord[] } | null) => {
        if (active && data) setWords(data.words);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [driveConnectedJustNow]);

  const refreshOverview = useCallback(async () => {
    const res = await fetch("/api/vocab/overview", { cache: "no-store" });
    if (res.ok) {
      const data = (await res.json()) as VocabOverview;
      setOverview(data);
    }
  }, []);

  const refreshWords = useCallback(async () => {
    setIsLoadingWords(true);
    try {
      const res = await fetch("/api/vocab/words", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { words: VocabWord[] };
        setWords(data.words);
      }
    } finally {
      setIsLoadingWords(false);
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    setIsLoadingSessions(true);
    try {
      const res = await fetch("/api/vocab/sessions?limit=60", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { sessions: QuizSessionView[] };
        setSessions(data.sessions);
      }
    } finally {
      setIsLoadingSessions(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshOverview(), refreshWords(), refreshSessions()]);
  }, [refreshOverview, refreshSessions, refreshWords]);

  const handleSelectTab = useCallback(
    (tabId: VocabTabId) => {
      setActiveTab(tabId);
      if (tabId !== "lexicon") {
        setLexiconClarityOnly(false);
      }
      if ((tabId === "mastery" || tabId === "lexicon") && words.length === 0) {
        void refreshWords();
      }
      if (tabId === "sessions" && sessions.length === 0) {
        void refreshSessions();
      }
    },
    [refreshSessions, refreshWords, sessions.length, words.length]
  );

  const handleOpenFlaggedPhrases = useCallback(() => {
    setLexiconClarityOnly(true);
    setActiveTab("lexicon");
    if (words.length === 0) {
      void refreshWords();
    }
  }, [refreshWords, words.length]);

  // Auto-launch requested slot when clicking a dashboard quiz notification
  useEffect(() => {
    if (!autoLaunchSlot || !shouldAutoLaunch) return;
    window.history.replaceState({}, "", "/vocab");
    let cancelled = false;
    fetch("/api/vocab/sessions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slot: autoLaunchSlot,
        drillFormat: "mixed",
      }),
    })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          session?: QuizSessionView;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error || "Failed to launch quiz session.");
        }
        return data;
      })
      .then((data) => {
        if (!cancelled && data.session) {
          setSession(data.session);
          void refreshOverview();
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setBannerError(
            err instanceof Error ? err.message : "Failed to launch quiz."
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsStarting(false);
      });
    return () => {
      cancelled = true;
    };
  }, [autoLaunchSlot, refreshOverview, shouldAutoLaunch]);

  const handleStartQuiz = useCallback(
    async (
      slot?: QuizSlot,
      targetWordId?: number,
      overrideFormat?: DrillFormat,
      targetSenseId?: number
    ) => {
      if (isStarting) return;
      setIsStarting(true);
      setBannerError(null);
      try {
        const res = await fetch("/api/vocab/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slot: slot ?? overview.recommendedSlot,
            drillFormat: overrideFormat ?? drillFormat,
            targetWordId,
            targetSenseId,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setBannerError(data.error || "Failed to generate quiz session.");
          return;
        }
        setSession(data.session as QuizSessionView);
        setActiveTab("drill");
        await refreshOverview();
      } catch {
        setBannerError("Network error starting quiz.");
      } finally {
        setIsStarting(false);
      }
    },
    [drillFormat, isStarting, overview.recommendedSlot, refreshOverview]
  );

  const handleLoadSession = useCallback(async (sessionId: number) => {
    setBannerError(null);
    const res = await fetch(`/api/vocab/sessions/${sessionId}`, {
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as { session: QuizSessionView };
      setSession(data.session);
      setActiveTab("drill");
    }
  }, []);

  const handleAbandonSession = useCallback(
    async (sessionId: number) => {
      const res = await fetch(`/api/vocab/sessions/${sessionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSession(null);
        await refreshOverview();
      }
    },
    [refreshOverview]
  );

  const handleSessionUpdated = useCallback(
    (nextSession: QuizSessionView, nextOverview: VocabOverview) => {
      setSession(nextSession);
      setOverview(nextOverview);
      // Invalidate lazy lists so next tab visit is fresh
      setWords([]);
      setSessions([]);
    },
    []
  );

  const handleSyncDrive = useCallback(
    async (direction: "pull" | "push" | "both") => {
      if (isSyncing) return;
      setIsSyncing(true);
      setSyncMessage(null);
      setSyncError(null);
      try {
        const res = await fetch("/api/vocab/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ direction }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSyncError(data.error || "Google Drive sync failed.");
          return;
        }
        if (data.overview) {
          setOverview(data.overview as VocabOverview);
        }
        const parts: string[] = [];
        if (data.pull) {
          parts.push(
            `Pulled Vocabulary List (${data.pull.addedCount} new entries added).`
          );
        }
        if (data.push) {
          parts.push(
            `Pushed ${data.push.trackedWordsExported} tracked words & ${data.push.sessionsExported} sessions to Mastery Sheet.`
          );
        }
        setSyncMessage(parts.join(" "));
        await refreshAll();
      } catch {
        setSyncError("Network error while syncing with Google Drive.");
      } finally {
        setIsSyncing(false);
      }
    },
    [isSyncing, refreshAll]
  );

  const handleDisconnectDrive = useCallback(async () => {
    setIsSyncing(true);
    setSyncMessage(null);
    setSyncError(null);
    try {
      const res = await fetch("/api/vocab/sync", { method: "DELETE" });
      if (res.ok) {
        const data = await res.json();
        if (data.overview) setOverview(data.overview as VocabOverview);
        setSyncMessage("Disconnected Google Drive sync token.");
      }
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  };

  const initials = getInitials(user.name, user.email);

  return (
    <div className="fui-chroma-grid relative min-h-screen w-full p-3 sm:p-4 lg:p-5">
      <div className="fui-grunge-overlay" aria-hidden="true" />
      <div className="fui-grain-layer" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1620px] flex-col">
        {/* Top Command Bar for MIND // VOCAB */}
        <header className="mb-4 pb-3">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className="fui-white-pill rounded-[2px] px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.2em] transition-opacity hover:opacity-90"
              >
                ← CONTROL TOWER
              </Link>

              <div className="hidden items-center gap-2 sm:flex" aria-hidden="true">
                <span className="h-4 w-4 border-2 border-[#3cc9e8]/75" />
                <span className="h-4 w-1.5 bg-[#ed6748]" />
              </div>

              <nav className="flex flex-wrap items-center gap-1.5 border-l border-[#3cc9e8]/20 pl-3">
                {VOCAB_TABS.map((tab) => {
                  const isActive = tab.id === activeTab;
                  const isRed = tab.accent === "red";
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectTab(tab.id)}
                      className={`group relative flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] transition-all ${
                        isActive
                          ? isRed
                            ? "border-[#ed6748]/80 bg-[#ed6748]/12 text-[#ed6748]"
                            : "border-[#3cc9e8]/80 bg-[#3cc9e8]/10 text-[#ddf4f9]"
                          : "border-transparent bg-transparent text-[#5e737a] hover:border-[#3cc9e8]/25 hover:text-[#a8c4c9]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 ${
                          isActive
                            ? isRed
                              ? "bg-[#ed6748]"
                              : "bg-[#3cc9e8]"
                            : "bg-[#2b3b40] group-hover:bg-[#3cc9e8]/60"
                        }`}
                      />
                      <span>{tab.label}</span>
                      {tab.id === "lexicon" &&
                        overview.stats.ambiguousPhrasesCount > 0 && (
                          <span className="ml-1 border border-[#ed6748]/70 bg-[#ed6748]/20 px-1.5 py-0.2 font-mono text-[8px] font-semibold text-[#ff9379]">
                            {overview.stats.ambiguousPhrasesCount}
                          </span>
                        )}
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 xl:justify-end">
              <button
                type="button"
                onClick={() => {
                  setAddModalMode("single");
                  setAddModalOpen(true);
                }}
                className="border border-[#3cc9e8]/70 bg-[#3cc9e8]/14 px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ddf4f9] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a]"
              >
                + ADD WORD / PHRASE
              </button>

              <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.16em]">
                <span className="text-[#566b72]">MIND // VOCAB</span>
                <span className="chroma-teal">
                  {overview.engine.geminiConfigured ? "GEMINI HYBRID" : "LOCAL CACHE"}
                </span>
                <span className="text-[#4a5c63]">|</span>
                <span className="text-[#789198]">{clockText}</span>
              </div>

              <div className="flex items-center gap-2 border-l border-[#3cc9e8]/20 pl-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center border border-[#3cc9e8]/45 bg-[#0c161d] font-mono text-[9px] font-semibold text-[#ddf4f9]">
                    {initials}
                  </span>
                  <div className="hidden text-left sm:block">
                    <div className="max-w-[140px] truncate font-mono text-[9px] tracking-[0.12em] text-[#ddf4f9]">
                      {user.name}
                    </div>
                    <div className="max-w-[140px] truncate font-mono text-[8px] text-[#5c727a]">
                      {user.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                  className="border border-[#ed6748]/40 px-2 py-1 font-mono text-[9px] tracking-[0.14em] text-[#ed6748] transition-colors hover:bg-[#ed6748] hover:text-[#05080a] disabled:opacity-50"
                >
                  {isSigningOut ? "EXIT..." : "SIGN OUT"}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full border border-[#3cc9e8]/70" />
            <div className="fui-hairline flex-1" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9]/80" />
          </div>
        </header>

        {bannerError && (
          <div className="mb-4 flex items-center justify-between border border-[#ed6748]/60 bg-[#ed6748]/14 px-4 py-2.5 font-mono text-xs text-[#ff9d86]">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="ml-4 text-[10px] underline"
            >
              DISMISS
            </button>
          </div>
        )}

        {/* Active Sub-View */}
        <main>
          {activeTab === "drill" && isStarting && !session ? (
            <section className="fui-zone flex flex-col items-center justify-center gap-4 px-6 py-16 text-center">
              <div className="flex items-center gap-2.5 font-mono text-xs tracking-[0.22em] text-[#3cc9e8]">
                <span className="h-2.5 w-2.5 animate-fui-pulse bg-[#3cc9e8]" />
                <span>
                  INITIALIZING{" "}
                  {(autoLaunchSlot ?? overview.recommendedSlot).toUpperCase()}{" "}
                  DRILL
                </span>
              </div>
              <h1 className="chroma-white font-sans text-2xl font-medium tracking-[0.08em]">
                GENERATING 4-QUESTION SPARRING DRILL...
              </h1>
              <p className="max-w-md font-mono text-xs text-[#789198]">
                Selecting error-bias + discovery targets and preparing your
                Active Production prompt via {overview.engine.geminiModel}.
              </p>
            </section>
          ) : (
            activeTab === "drill" && (
              <DrillConsole
                key={session?.id ?? "standby"}
                overview={overview}
                session={session}
                drillFormat={drillFormat}
                onChangeDrillFormat={setDrillFormat}
                words={words}
                isLoadingWords={isLoadingWords}
                isStarting={isStarting}
                onStartQuiz={handleStartQuiz}
                onLoadSession={handleLoadSession}
                onAbandonSession={handleAbandonSession}
                onExitSession={() => setSession(null)}
                onSessionUpdated={handleSessionUpdated}
                onOpenMastery={() => handleSelectTab("mastery")}
                onOpenFlaggedPhrases={handleOpenFlaggedPhrases}
                onOpenAddWord={(mode = "single") => {
                  setAddModalMode(mode);
                  setAddModalOpen(true);
                }}
                onEnsureWordsLoaded={refreshWords}
                onQuickSyncSheet={() => handleSyncDrive("push")}
                isSyncing={isSyncing}
              />
            )
          )}

          {activeTab === "mastery" && (
            <MasteryMatrix
              overview={overview}
              words={words}
              isLoading={isLoadingWords}
              isStartingQuiz={isStarting}
              onDrillWord={(wordId, format, senseId) =>
                handleStartQuiz("bonus", wordId, format, senseId)
              }
            />
          )}

          {activeTab === "sessions" && (
            <SessionLog
              sessions={sessions}
              isLoading={isLoadingSessions}
              onResumeSession={handleLoadSession}
            />
          )}

          {activeTab === "lexicon" && (
            <LexiconManager
              key={lexiconClarityOnly ? "clarity-filter" : "all-lexicon"}
              overview={overview}
              words={words}
              initialOnlyNeedsClarity={lexiconClarityOnly}
              onRefreshAll={refreshAll}
              onOpenBulkAdd={() => {
                setAddModalMode("bulk");
                setAddModalOpen(true);
              }}
              onDrillSense={(wordId, senseId, format) =>
                handleStartQuiz("bonus", wordId, format, senseId)
              }
              onSyncDrive={handleSyncDrive}
              onDisconnectDrive={handleDisconnectDrive}
              isSyncing={isSyncing}
              syncMessage={syncMessage}
              syncError={syncError}
            />
          )}
        </main>
      </div>

      <AddWordModal
        key={`${addModalOpen}-${addModalMode}`}
        isOpen={addModalOpen}
        initialMode={addModalMode}
        geminiConfigured={overview.engine.geminiConfigured}
        onClose={() => setAddModalOpen(false)}
        onWordsAdded={async (nextOverview) => {
          setOverview(nextOverview);
          await refreshWords();
        }}
        onDrillNewWord={(wordId, format) =>
          handleStartQuiz("bonus", wordId, format)
        }
      />
    </div>
  );
}
