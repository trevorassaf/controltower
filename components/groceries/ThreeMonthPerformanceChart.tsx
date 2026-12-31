"use client";

import { useMemo, useState } from "react";
import {
  CATEGORY_META,
  GROCERY_CATEGORIES,
  type GroceryAnalyticsOverview,
  type MonthlyBudgetSnapshot,
} from "@/lib/groceries/types";
import { formatDollars, formatSignedDollars, formatWholeDollars } from "./format";

interface ThreeMonthPerformanceChartProps {
  overview: GroceryAnalyticsOverview;
  channel?: "grocery" | "doordash";
  onSelectMonthFilter: (monthYm: string) => void;
}

export function ThreeMonthPerformanceChart({
  overview,
  channel = "grocery",
  onSelectMonthFilter,
}: ThreeMonthPerformanceChartProps) {
  const isDoorDash = channel === "doordash";
  const series = isDoorDash
    ? overview.doordash.fourMonthSeries
    : overview.fourMonthSeries;
  const pastThree = isDoorDash
    ? overview.doordash.pastThreeMonths
    : overview.pastThreeMonths;
  const budget = isDoorDash
    ? overview.doordash.monthlyBudgetCents
    : overview.monthlyBudgetCents;
  const summary = isDoorDash
    ? overview.doordash.threeMonthSummary
    : overview.threeMonthSummary;

  const [chartMode, setChartMode] = useState<"budget" | "category">("budget");
  const [selectedMonthYm, setSelectedMonthYm] = useState<string>(
    pastThree[pastThree.length - 1]?.month ?? overview.currentMonth
  );

  const selectedSnapshot: MonthlyBudgetSnapshot | undefined =
    series.find((m) => m.month === selectedMonthYm) ?? series[series.length - 1];

  const W = 560;
  const H = 225;
  const padL = 54;
  const padR = 18;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMaxCents = useMemo(() => {
    const peak = Math.max(budget * 1.2, ...series.map((m) => m.spendCents * 1.15));
    const step = budget <= 75_000 ? 10_000 : 25_000;
    return Math.max(budget * 1.2, Math.ceil(peak / step) * step);
  }, [budget, series]);

  const yForCents = (cents: number) =>
    padT + plotH - (Math.min(cents, yMaxCents) / Math.max(1, yMaxCents)) * plotH;

  const budgetY = yForCents(budget);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMaxCents * f));

  const slotWidth = plotW / Math.max(1, series.length);
  const barWidth = Math.min(72, slotWidth * 0.54);

  const topCategoriesForSelected = useMemo(() => {
    if (!selectedSnapshot) return [];
    return GROCERY_CATEGORIES.map((cat) => ({
      cat,
      cents: selectedSnapshot.categoryTotals[cat] ?? 0,
      meta: CATEGORY_META[cat],
    }))
      .filter((c) => c.cents > 0)
      .sort((a, b) => b.cents - a.cents)
      .slice(0, 4);
  }, [selectedSnapshot]);

  return (
    <section className="fui-zone p-4 sm:p-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3cc9e8]/16 pb-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.2em] text-[#5e747c]">
            <span className="h-1.5 w-1.5 bg-[#ed6748]" />
            <span>
              {isDoorDash
                ? "DD-02 // DOORDASH PAST 3 MONTHS PERFORMANCE"
                : "CH-02 // PAST 3 MONTHS BUDGET PERFORMANCE"}
            </span>
          </div>
          <h2 className="mt-1 font-sans text-lg font-medium tracking-[0.06em] text-[#e4f6fa]">
            {isDoorDash ? "DOORDASH " : ""}3-MONTH HISTORY VS{" "}
            {formatWholeDollars(budget)} TARGET
          </h2>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChartMode("budget")}
            className={`border px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] transition-colors ${
              chartMode === "budget"
                ? "border-[#3cc9e8] bg-[#3cc9e8]/15 text-[#ddf4f9]"
                : "border-[#3cc9e8]/20 text-[#6d848c] hover:text-[#c8dce2]"
            }`}
          >
            BUDGET VARIANCE
          </button>
          <button
            type="button"
            onClick={() => setChartMode("category")}
            className={`border px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] transition-colors ${
              chartMode === "category"
                ? "border-[#3cc9e8] bg-[#3cc9e8]/15 text-[#ddf4f9]"
                : "border-[#3cc9e8]/20 text-[#6d848c] hover:text-[#c8dce2]"
            }`}
          >
            CATEGORY STACK
          </button>
        </div>
      </div>

      {/* 3-Month Executive Summary Strip */}
      <div className="mt-3 grid grid-cols-3 gap-2 border border-[#3cc9e8]/14 bg-[#070b0f]/85 p-2.5 font-mono">
        <div>
          <div className="text-[8px] tracking-[0.16em] text-[#5e747c]">
            3-MO AVG SPEND
          </div>
          <div className="mt-0.5 text-sm text-[#e4f6fa]">
            {formatDollars(summary.avgMonthlySpendCents)}
          </div>
        </div>
        <div className="border-x border-[#3cc9e8]/14 px-2.5">
          <div className="text-[8px] tracking-[0.16em] text-[#5e747c]">
            3-MO NET VARIANCE
          </div>
          <div
            className={`mt-0.5 text-sm ${
              summary.netVarianceCents > 0 ? "text-[#ed6748]" : "text-[#39e58c]"
            }`}
          >
            {formatSignedDollars(summary.netVarianceCents)}
          </div>
        </div>
        <div className="pl-1">
          <div className="text-[8px] tracking-[0.16em] text-[#5e747c]">
            ON-TARGET SCORE
          </div>
          <div className="mt-0.5 text-sm text-[#4bd0ec]">
            {summary.monthsUnderBudget}/3 MONTHS
          </div>
        </div>
      </div>

      {/* Main Oscilloscope Bar Comparison SVG */}
      <div className="fui-osc-grid mt-3 border border-[#3cc9e8]/18 p-2">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="h-[220px] w-full select-none"
          role="img"
          aria-label={`Past 3 months grocery spending performance relative to ${formatWholeDollars(budget)} monthly budget`}
        >
          {/* Horizontal gridlines */}
          {yTicks.map((cents) => {
            const y = yForCents(cents);
            return (
              <g key={cents}>
                <line
                  x1={padL}
                  y1={y}
                  x2={W - padR}
                  y2={y}
                  stroke="#3cc9e8"
                  strokeOpacity="0.11"
                  strokeWidth="1"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#627a82"
                  fontSize="9"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {formatWholeDollars(cents)}
                </text>
              </g>
            );
          })}

          {/* Separator between past 3 completed months and current live MTD */}
          {series.length === 4 && (
            <g>
              <line
                x1={padL + slotWidth * 3}
                y1={padT - 8}
                x2={padL + slotWidth * 3}
                y2={padT + plotH}
                stroke="#3cc9e8"
                strokeOpacity="0.26"
                strokeDasharray="3 4"
              />
              <text
                x={padL + slotWidth * 1.5}
                y={13}
                textAnchor="middle"
                fill="#789198"
                fontSize="8"
                fontFamily="var(--font-jetbrains-mono), monospace"
              >
                PAST 3 COMPLETED MONTHS
              </text>
              <text
                x={padL + slotWidth * 3.5}
                y={13}
                textAnchor="middle"
                fill="#4bd0ec"
                fontSize="8"
                fontFamily="var(--font-jetbrains-mono), monospace"
              >
                LIVE MTD
              </text>
            </g>
          )}

          {/* Bars */}
          {series.map((m, idx) => {
            const centerX = padL + slotWidth * (idx + 0.5);
            const barX = centerX - barWidth / 2;
            const baselineY = padT + plotH;
            const topY = yForCents(m.spendCents);
            const barHeight = Math.max(0, baselineY - topY);
            const isSelected = selectedSnapshot?.month === m.month;
            const isOver = m.spendCents > budget;

            return (
              <g
                key={m.month}
                className="cursor-pointer"
                onClick={() => setSelectedMonthYm(m.month)}
                onMouseEnter={() => setSelectedMonthYm(m.month)}
              >
                {/* Selection highlight backdrop */}
                {isSelected && (
                  <rect
                    x={barX - 8}
                    y={padT}
                    width={barWidth + 16}
                    height={plotH}
                    fill="#3cc9e8"
                    fillOpacity="0.06"
                    stroke="#3cc9e8"
                    strokeOpacity="0.24"
                    strokeWidth="1"
                  />
                )}

                {chartMode === "budget" ? (
                  <>
                    {/* Under-budget portion */}
                    {m.spendCents > 0 && (
                      <rect
                        x={barX}
                        y={isOver ? budgetY : topY}
                        width={barWidth}
                        height={
                          isOver ? Math.max(0, baselineY - budgetY) : barHeight
                        }
                        fill={
                          m.isCurrentMonth
                            ? "#3cc9e8"
                            : isOver
                              ? "#4bd0ec"
                              : "#39e58c"
                        }
                        fillOpacity={m.isCurrentMonth ? 0.55 : 0.72}
                        stroke={
                          m.isCurrentMonth
                            ? "#3cc9e8"
                            : isOver
                              ? "#4bd0ec"
                              : "#39e58c"
                        }
                        strokeWidth="1.2"
                      />
                    )}
                    {/* Over-budget coral cap */}
                    {isOver && (
                      <rect
                        x={barX}
                        y={topY}
                        width={barWidth}
                        height={Math.max(2, budgetY - topY)}
                        fill="#ed6748"
                        fillOpacity="0.88"
                        stroke="#ff9379"
                        strokeWidth="1"
                      />
                    )}
                  </>
                ) : (
                  /* Category stacked column */
                  (() => {
                    let accCents = 0;
                    return GROCERY_CATEGORIES.map((cat) => {
                      const val = m.categoryTotals[cat] ?? 0;
                      if (val <= 0) return null;
                      const segBottom = yForCents(accCents);
                      accCents += val;
                      const segTop = yForCents(accCents);
                      const segH = Math.max(1, segBottom - segTop);
                      return (
                        <rect
                          key={cat}
                          x={barX}
                          y={segTop}
                          width={barWidth}
                          height={segH}
                          fill={CATEGORY_META[cat].color}
                          fillOpacity="0.82"
                          stroke="#080b0e"
                          strokeWidth="0.6"
                        />
                      );
                    });
                  })()
                )}

                {/* Value readout above bar */}
                <text
                  x={centerX}
                  y={Math.max(padT + 10, topY - 6)}
                  textAnchor="middle"
                  fill={
                    m.spendCents === 0
                      ? "#526870"
                      : isOver
                        ? "#ff9379"
                        : "#e4f6fa"
                  }
                  fontSize="10"
                  fontWeight="600"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {formatWholeDollars(m.spendCents)}
                </text>

                {/* X-axis month label + utilization */}
                <text
                  x={centerX}
                  y={H - 16}
                  textAnchor="middle"
                  fill={isSelected ? "#e4f6fa" : "#8ba5ad"}
                  fontSize="9.5"
                  fontWeight={isSelected ? "600" : "400"}
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {m.label}
                </text>
                <text
                  x={centerX}
                  y={H - 5}
                  textAnchor="middle"
                  fill={
                    m.spendCents === 0
                      ? "#4a5f66"
                      : isOver
                        ? "#ed6748"
                        : "#39e58c"
                  }
                  fontSize="8"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                >
                  {m.spendCents === 0
                    ? "NO DATA"
                    : `${m.varianceCents > 0 ? "+" : ""}${formatWholeDollars(
                        m.varianceCents
                      )} (${m.utilizationPct}%)`}
                </text>
              </g>
            );
          })}

          {/* $2,000 Monthly Budget Benchmark Line (drawn on top of bars) */}
          <line
            x1={padL}
            y1={budgetY}
            x2={W - padR}
            y2={budgetY}
            stroke="#ed6748"
            strokeWidth="1.8"
            strokeDasharray="6 4"
          />
          <rect
            x={padL + 6}
            y={Math.max(padT + 2, budgetY - 15)}
            width="112"
            height="13"
            fill="#1b0d0b"
            stroke="#ed6748"
            strokeOpacity="0.7"
            strokeWidth="0.8"
          />
          <text
            x={padL + 62}
            y={Math.max(padT + 11, budgetY - 6)}
            textAnchor="middle"
            fill="#ff9379"
            fontSize="8"
            fontFamily="var(--font-jetbrains-mono), monospace"
          >
            BUDGET {formatWholeDollars(budget)}
          </text>
        </svg>
      </div>

      {/* Selected Month Drilldown Strip */}
      {selectedSnapshot && (
        <div className="mt-2.5 flex flex-col gap-2 border border-[#3cc9e8]/14 bg-[#070b0f]/90 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px]">
            <span className="font-semibold text-[#ddf4f9]">
              {selectedSnapshot.label}
              {selectedSnapshot.isCurrentMonth ? " (MTD)" : ""}
            </span>
            <span className="text-[#8ba5ad]">
              {selectedSnapshot.tripCount}{" "}
              {isDoorDash ? "ORDERS" : "TRIPS"} · AVG{" "}
              {formatDollars(selectedSnapshot.avgBasketCents)}
            </span>
            <span
              className={
                selectedSnapshot.varianceCents > 0
                  ? "text-[#ed6748]"
                  : "text-[#39e58c]"
              }
            >
              {selectedSnapshot.varianceCents > 0
                ? `${formatDollars(selectedSnapshot.overageCents)} OVER`
                : `${formatDollars(selectedSnapshot.remainingCents)} UNDER`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {topCategoriesForSelected.slice(0, 3).map((c) => (
              <span
                key={c.cat}
                className="flex items-center gap-1 border border-[#3cc9e8]/18 px-1.5 py-0.5 font-mono text-[8px] text-[#9eb7bf]"
              >
                <span
                  className="h-1.5 w-1.5"
                  style={{ backgroundColor: c.meta.color }}
                />
                {c.meta.shortLabel} {formatWholeDollars(c.cents)}
              </span>
            ))}

            {selectedSnapshot.tripCount > 0 && (
              <button
                type="button"
                onClick={() => onSelectMonthFilter(selectedSnapshot.month)}
                className="border border-[#3cc9e8]/45 px-2 py-0.5 font-mono text-[9px] tracking-[0.12em] text-[#4bd0ec] transition-colors hover:bg-[#3cc9e8] hover:text-[#05080a]"
              >
                {isDoorDash ? "VIEW ORDERS →" : "VIEW RECEIPTS →"}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
