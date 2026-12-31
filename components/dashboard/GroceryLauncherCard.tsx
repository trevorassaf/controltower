"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { GroceryAnalyticsOverview } from "@/lib/groceries/types";
import { formatWholeDollars } from "@/components/groceries/format";

export function GroceryLauncherCard() {
  const [overview, setOverview] = useState<GroceryAnalyticsOverview | null>(
    null
  );

  useEffect(() => {
    let active = true;
    fetch("/api/groceries/overview", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: GroceryAnalyticsOverview | null) => {
        if (active && data) setOverview(data);
      })
      .catch(() => {
        // Non-blocking dashboard widget
      });
    return () => {
      active = false;
    };
  }, []);

  const budget = overview?.monthlyBudgetCents ?? 210_000;
  const spend = overview?.currentMonthSummary.spendCents ?? 0;
  const pct = overview?.currentMonthSummary.utilizationPct ?? 0;
  const status = overview?.currentMonthSummary.status ?? "on_track";

  return (
    <section className="fui-zone mb-4 flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 bg-[#3cc9e8]" />
          <span className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#ddf4f9]">
            PROVISIONS // GROCERY OPS
          </span>
        </div>

        <span className="hidden text-[#3cc9e8]/30 sm:inline">|</span>

        {/* 10-Cell Compact Budget Proximity Meter */}
        <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.14em]">
          <div className="flex items-center gap-[2px]" aria-hidden="true">
            {Array.from({ length: 10 }, (_, idx) => {
              const threshold = (idx + 1) * 10;
              const filled = pct >= threshold - 5;
              const cls = !filled
                ? "bg-[#172027]"
                : status === "over_limit"
                  ? "bg-[#ed6748]"
                  : "bg-[#3cc9e8]";
              return <span key={idx} className={`h-2.5 w-2 ${cls}`} />;
            })}
          </div>
          <span
            className={
              status === "over_limit" ? "text-[#ed6748]" : "text-[#4bd0ec]"
            }
          >
            {formatWholeDollars(spend)} / {formatWholeDollars(budget)} ({pct}%)
          </span>
        </div>

        {/* Past 3 Months Status Pills */}
        {overview && (
          <div className="hidden flex-wrap items-center gap-1.5 font-mono text-[9px] tracking-[0.12em] xl:flex">
            {overview.pastThreeMonths.map((m) => {
              const over = m.spendCents > m.budgetCents;
              const empty = m.spendCents === 0;
              const cls = empty
                ? "border-[#3cc9e8]/18 text-[#5e747c]"
                : over
                  ? "border-[#ed6748]/65 bg-[#ed6748]/14 text-[#ff9379]"
                  : "border-[#39e58c]/60 bg-[#39e58c]/12 text-[#8ff5bd]";
              return (
                <span key={m.month} className={`border px-1.5 py-0.5 ${cls}`}>
                  {m.shortLabel} {formatWholeDollars(m.spendCents)}
                </span>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
        {overview && (
          <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.14em] text-[#789198]">
            <span>
              DOORDASH{" "}
              <span
                className={
                  overview.doordash.currentMonthSummary.overageCents > 0
                    ? "text-[#ed6748]"
                    : "chroma-teal"
                }
              >
                {formatWholeDollars(
                  overview.doordash.currentMonthSummary.spendCents
                )}
                /{formatWholeDollars(overview.doordash.monthlyBudgetCents)}
              </span>
            </span>
            <span>
              3-MO ON TARGET{" "}
              <span className="chroma-teal">
                {overview.threeMonthSummary.monthsUnderBudget}/3
              </span>
            </span>
          </div>
        )}

        <Link
          href="/groceries"
          className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/15 px-3.5 py-1.5 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#ddf4f9] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a]"
        >
          LAUNCH GROCERY OPS →
        </Link>
      </div>
    </section>
  );
}
