"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { VocabOverview, VocabQuizNotification } from "@/lib/vocab/types";

function formatNotificationHeadline(notif: VocabQuizNotification): string {
  if (notif.status === "in_progress") {
    return `${notif.label} (${notif.scheduledTime} PT) is in progress — finish your drill.`;
  }
  if (notif.status === "starting_soon") {
    return `${notif.label} (${notif.scheduledTime} PT) starts in ${notif.minutesUntilStart} min.`;
  }
  if (notif.status === "overdue") {
    const overdueMins = Math.abs(notif.minutesUntilStart);
    const hrs = Math.floor(overdueMins / 60);
    const mins = overdueMins % 60;
    const duration = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
    return `${notif.label} (${notif.scheduledTime} PT) is overdue by ${duration}.`;
  }
  return `Time to start your ${notif.label} (${notif.scheduledTime} PT).`;
}

export function VocabLauncherCard() {
  const router = useRouter();
  const [overview, setOverview] = useState<VocabOverview | null>(null);
  const [launchingSlot, setLaunchingSlot] = useState<string | null>(null);
  // Tracks which notification signature the user temporarily dismissed during this page view
  // (resets on reload, navigation back to /, or when a new scheduled slot triggers)
  const [dismissedSig, setDismissedSig] = useState<string | null>(null);

  const loadOverview = useCallback(() => {
    fetch("/api/vocab/overview", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: VocabOverview | null) => {
        if (data) setOverview(data);
      })
      .catch(() => {
        // Non-blocking dashboard widget
      });
  }, []);

  useEffect(() => {
    loadOverview();
    const interval = setInterval(loadOverview, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") loadOverview();
    };
    window.addEventListener("focus", loadOverview);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", loadOverview);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [loadOverview]);

  const activeNotifications = overview?.activeNotifications ?? [];
  const primaryNotification = activeNotifications[0] ?? null;
  const notificationSig =
    overview && activeNotifications.length > 0
      ? `${overview.todayDate}:${activeNotifications.map((n) => n.slot).join(",")}`
      : null;

  const isModalVisible =
    primaryNotification !== null &&
    notificationSig !== null &&
    dismissedSig !== notificationSig;

  useEffect(() => {
    if (!isModalVisible || !notificationSig) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setDismissedSig(notificationSig);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isModalVisible, notificationSig]);

  const handleLaunchSlot = useCallback(
    (slot: Exclude<VocabQuizNotification["slot"], never>) => {
      if (launchingSlot) return;
      setLaunchingSlot(slot);
      router.push(`/vocab?launch=${slot}`);
    },
    [launchingSlot, router]
  );

  const doneCount = overview
    ? overview.cadence.filter((c) => c.status === "completed").length
    : 0;

  return (
    <>
      {/* Modal Notification Overlay on top of the main Control Tower UI */}
      {isModalVisible && primaryNotification && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Scheduled vocabulary quiz notification"
          onClick={() => setDismissedSig(notificationSig)}
        >
          <div
            className={`fui-zone relative w-full max-w-md cursor-pointer overflow-hidden border p-5 shadow-[0_0_50px_rgba(0,0,0,0.92)] transition-transform hover:scale-[1.005] ${
              primaryNotification.status === "overdue"
                ? "border-[#ed6748] bg-[#160a09] shadow-[inset_0_0_42px_rgba(237,103,72,0.16),0_0_38px_rgba(237,103,72,0.28)]"
                : "border-[#3cc9e8]/80 bg-[#080d12] shadow-[0_0_32px_rgba(60,201,232,0.18)]"
            }`}
            onClick={(e) => {
              e.stopPropagation();
              handleLaunchSlot(primaryNotification.slot);
            }}
          >
            {/* Top alert bar */}
            <div
              className={`absolute inset-x-0 top-0 h-1 ${
                primaryNotification.status === "overdue"
                  ? "bg-[#ed6748]"
                  : "bg-[#3cc9e8]"
              }`}
              aria-hidden="true"
            />

            {/* Modal Header */}
            <div
              className={`flex items-start justify-between gap-3 border-b pb-3 pt-1 ${
                primaryNotification.status === "overdue"
                  ? "border-[#ed6748]/35"
                  : "border-white/10"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`h-3 w-3 shrink-0 animate-fui-pulse ${
                    primaryNotification.status === "overdue"
                      ? "bg-[#ed6748] shadow-[0_0_12px_rgba(237,103,72,0.85)]"
                      : "bg-[#3cc9e8]"
                  }`}
                />
                <span
                  className={`font-mono font-bold tracking-[0.18em] ${
                    primaryNotification.status === "overdue"
                      ? "chroma-red text-sm sm:text-base"
                      : "chroma-teal text-xs sm:text-sm"
                  }`}
                >
                  {primaryNotification.status === "overdue"
                    ? "VOCAB QUIZ OVERDUE"
                    : primaryNotification.status === "starting_soon"
                      ? "UPCOMING VOCAB QUIZ"
                      : primaryNotification.status === "in_progress"
                        ? "VOCAB QUIZ IN PROGRESS"
                        : "VOCAB QUIZ DUE NOW"}
                </span>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDismissedSig(notificationSig);
                }}
                className={`border px-2 py-0.5 font-mono text-[9px] tracking-[0.14em] ${
                  primaryNotification.status === "overdue"
                    ? "border-[#ed6748]/45 text-[#ff9d86] hover:border-[#ed6748] hover:text-[#ffd8ce]"
                    : "border-[#3cc9e8]/25 text-[#789198] hover:border-[#3cc9e8]/60 hover:text-[#ddf4f9]"
                }`}
                aria-label="Close notification temporarily"
              >
                ESC ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="mt-4">
              <div className="font-mono text-[10px] tracking-[0.16em] text-[#789198]">
                MIND // DAILY VOCAB · {overview?.todayDate}
              </div>
              <h2 className="mt-1 font-sans text-xl font-semibold tracking-[0.06em] text-[#e8f6fa]">
                {primaryNotification.label.toUpperCase()}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#9eb5bc]">
                {formatNotificationHeadline(primaryNotification)}
              </p>

              {/* Show all pending today-slots if more than one is awaiting completion */}
              {activeNotifications.length > 1 && (
                <div
                  className={`mt-4 border p-3 ${
                    primaryNotification.status === "overdue"
                      ? "border-[#ed6748]/35 bg-[#0e0606]/90"
                      : "border-white/10 bg-[#05080b]/90"
                  }`}
                >
                  <div
                    className={`mb-2 font-mono text-[9px] tracking-[0.18em] ${
                      primaryNotification.status === "overdue"
                        ? "text-[#ed6748]"
                        : "text-[#789198]"
                    }`}
                  >
                    PENDING QUIZZES TODAY ({activeNotifications.length})
                  </div>
                  <div className="flex flex-col gap-1.5">
                    {activeNotifications.map((n) => (
                      <button
                        key={n.slot}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLaunchSlot(n.slot);
                        }}
                        className={`flex items-center justify-between border px-2.5 py-1.5 text-left font-mono text-[10px] transition-colors ${
                          n.status === "overdue"
                            ? "border-[#ed6748]/55 bg-[#ed6748]/10 text-[#ff9d86] hover:bg-[#ed6748] hover:text-[#05080a]"
                            : "border-[#3cc9e8]/35 text-[#ddf4f9] hover:bg-[#3cc9e8]/15"
                        }`}
                      >
                        <span>
                          {n.scheduledTime} PT · {n.label.toUpperCase()}
                        </span>
                        <span className="text-[9px] tracking-[0.14em]">
                          {launchingSlot === n.slot
                            ? "LAUNCHING..."
                            : n.status === "in_progress"
                              ? "RESUME →"
                              : "START →"}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer Actions */}
            <div
              className={`mt-5 flex flex-wrap items-center justify-between gap-2.5 border-t pt-4 ${
                primaryNotification.status === "overdue"
                  ? "border-[#ed6748]/30"
                  : "border-white/10"
              }`}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setDismissedSig(notificationSig);
                }}
                className={`border px-3 py-2 font-mono text-[10px] tracking-[0.14em] transition-colors ${
                  primaryNotification.status === "overdue"
                    ? "border-[#ed6748]/40 text-[#d99484] hover:border-[#ed6748] hover:text-[#ffe4dd]"
                    : "border-[#3cc9e8]/25 text-[#789198] hover:border-[#3cc9e8]/60 hover:text-[#ddf4f9]"
                }`}
              >
                LATER
              </button>

              <button
                type="button"
                disabled={launchingSlot !== null}
                onClick={(e) => {
                  e.stopPropagation();
                  handleLaunchSlot(primaryNotification.slot);
                }}
                className={`fui-chamfer border px-5 py-2 font-mono text-xs font-semibold tracking-[0.18em] transition-colors disabled:opacity-60 ${
                  primaryNotification.status === "overdue"
                    ? "border-[#ed6748] bg-[#ed6748]/30 text-[#fff0ec] shadow-[0_0_20px_rgba(237,103,72,0.28)] hover:bg-[#ed6748] hover:text-[#05080a]"
                    : "border-[#3cc9e8] bg-[#3cc9e8]/22 text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                }`}
              >
                {launchingSlot
                  ? "LAUNCHING QUIZ..."
                  : primaryNotification.status === "in_progress"
                    ? `RESUME ${primaryNotification.label.toUpperCase()} →`
                    : `START ${primaryNotification.label.toUpperCase()} →`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily Vocab Ops Summary Strip */}
      <section className="fui-zone mb-4 flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 bg-[#ed6748]" />
            <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#ddf4f9]">
              MIND // DAILY VOCAB OPS
            </span>
          </div>

          <span className="hidden text-[#3cc9e8]/30 sm:inline">|</span>

          {/* Daily Cadence LEDs (Morning & Evening) */}
          <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] tracking-[0.14em]">
            {(overview?.cadence ?? [
              { slot: "morning", scheduledTime: "08:00", status: "upcoming", score: null },
              { slot: "evening", scheduledTime: "19:00", status: "upcoming", score: null },
            ]).map((slot) => {
              const cls =
                slot.status === "completed"
                  ? "border-[#39e58c]/70 bg-[#39e58c]/14 text-[#8ff5bd]"
                  : slot.status === "overdue"
                    ? "border-[#ed6748]/70 bg-[#ed6748]/14 text-[#ff9379]"
                    : slot.status === "due"
                      ? "border-[#3cc9e8]/65 bg-[#3cc9e8]/12 text-[#ddf4f9]"
                      : slot.status === "in_progress"
                        ? "border-[#ddf4f9]/70 bg-[#ddf4f9]/12 text-[#ddf4f9]"
                        : "border-[#3cc9e8]/20 text-[#5e747c]";
              return (
                <span
                  key={slot.slot}
                  className={`border px-2 py-0.5 ${cls}`}
                >
                  {slot.scheduledTime}{" "}
                  {slot.score
                    ? `· ${slot.score}`
                    : slot.status === "overdue"
                      ? "· OVERDUE"
                      : slot.status === "due"
                        ? "· DUE"
                        : ""}
                </span>
              );
            })}
          </div>

          {overview && overview.highPriorityWords.length > 0 && (
            <div className="flex items-center gap-1.5 font-mono text-[10px] text-[#ed6748]">
              <span>MISS QUEUE:</span>
              <span className="text-[#ffd6cb]">
                {overview.highPriorityWords
                  .slice(0, 3)
                  .map((w) => w.term)
                  .join(", ")}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
          {overview && (
            <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.14em] text-[#789198]">
              <span>
                TODAY <span className="chroma-teal">{doneCount}/{overview.cadence.length}</span>
              </span>
              <span>
                ACC <span className="chroma-white">{overview.stats.overallAccuracy}%</span>
              </span>
              <span>
                LEXICON <span className="text-[#ddf4f9]">{overview.stats.totalWords}</span>
              </span>
            </div>
          )}

          {primaryNotification && !isModalVisible && (
            <button
              type="button"
              onClick={() => setDismissedSig(null)}
              className={`border px-2.5 py-1.5 font-mono text-[9px] font-semibold tracking-[0.14em] transition-colors ${
                primaryNotification.status === "overdue"
                  ? "border-[#ed6748]/70 text-[#ff9379] hover:bg-[#ed6748] hover:text-[#05080a]"
                  : "border-[#3cc9e8]/70 text-[#3cc9e8] hover:bg-[#3cc9e8] hover:text-[#05080a]"
              }`}
            >
              REMINDER ({activeNotifications.length})
            </button>
          )}

          <Link
            href="/vocab"
            className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/15 px-3.5 py-1.5 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#ddf4f9] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a]"
          >
            LAUNCH VOCAB DRILL →
          </Link>
        </div>
      </section>
    </>
  );
}
