"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { VocabOverview } from "@/lib/vocab/types";

export function VocabLauncherCard() {
  const [overview, setOverview] = useState<VocabOverview | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/vocab/overview", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: VocabOverview | null) => {
        if (active && data) setOverview(data);
      })
      .catch(() => {
        // Non-blocking dashboard widget
      });
    return () => {
      active = false;
    };
  }, []);

  const doneCount = overview
    ? overview.cadence.filter((c) => c.status === "completed").length
    : 0;

  return (
    <section className="fui-zone mb-4 flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 bg-[#ed6748]" />
          <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#ddf4f9]">
            MIND // DAILY VOCAB OPS
          </span>
        </div>

        <span className="hidden text-[#3cc9e8]/30 sm:inline">|</span>

        {/* 3 Daily Cadence LEDs */}
        <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] tracking-[0.14em]">
          {(overview?.cadence ?? [
            { slot: "morning", scheduledTime: "08:00", status: "upcoming", score: null },
            { slot: "afternoon", scheduledTime: "13:00", status: "upcoming", score: null },
            { slot: "evening", scheduledTime: "19:00", status: "upcoming", score: null },
          ]).map((slot) => {
            const cls =
              slot.status === "completed"
                ? "border-[#39e58c]/70 bg-[#39e58c]/14 text-[#8ff5bd]"
                : slot.status === "overdue"
                  ? "border-[#f58a38]/75 bg-[#f58a38]/16 text-[#ffb878]"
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
              TODAY <span className="chroma-teal">{doneCount}/3</span>
            </span>
            <span>
              ACC <span className="chroma-white">{overview.stats.overallAccuracy}%</span>
            </span>
            <span>
              LEXICON <span className="text-[#ddf4f9]">{overview.stats.totalWords}</span>
            </span>
          </div>
        )}

        <Link
          href="/vocab"
          className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/15 px-3.5 py-1.5 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#ddf4f9] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a]"
        >
          LAUNCH VOCAB DRILL →
        </Link>
      </div>
    </section>
  );
}
