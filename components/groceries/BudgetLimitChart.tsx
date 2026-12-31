"use client";

import { useMemo, useState } from "react";
import type { GroceryAnalyticsOverview } from "@/lib/groceries/types";
import { formatDollars, formatSignedDollars, formatWholeDollars } from "./format";

interface BudgetLimitChartProps {
  overview: GroceryAnalyticsOverview;
  channel?: "grocery" | "doordash";
  onUpdateBudget: (dollars: number) => Promise<void>;
}

export function BudgetLimitChart({
  overview,
  channel = "grocery",
  onUpdateBudget,
}: BudgetLimitChartProps) {
  const isDoorDash = channel === "doordash";
  const budget = isDoorDash
    ? overview.doordash.monthlyBudgetCents
    : overview.monthlyBudgetCents;
  const cur = isDoorDash
    ? {
        ...overview.doordash.currentMonthSummary,
        tripCount: overview.doordash.currentMonthSummary.orderCount,
        avgBasketCents: overview.doordash.currentMonthSummary.avgOrderCents,
      }
    : overview.currentMonthSummary;
  const dailyBurn = isDoorDash
    ? overview.doordash.currentMonthDailyBurn
    : overview.currentMonthDailyBurn;
  const series = isDoorDash
    ? overview.doordash.fourMonthSeries
    : overview.fourMonthSeries;

  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [isEditingBudget, setIsEditingBudget] = useState<boolean>(false);
  const [budgetDraft, setBudgetDraft] = useState<string>(
    String(Math.round(budget / 100))
  );
  const [isSavingBudget, setIsSavingBudget] = useState<boolean>(false);

  const pct = cur.utilizationPct;
  const clampedPct = Math.min(100, Math.max(0, pct));

  const accentHex =
    cur.status === "over_limit"
      ? "#ed6748"
      : "#3cc9e8";

  const statusBadge =
    cur.status === "over_limit"
      ? {
          text: "OVER BUDGET CEILING",
          cls: "border-[#ed6748]/70 bg-[#ed6748]/14 text-[#ff9379]",
        }
      : cur.status === "caution"
        ? {
            text: "APPROACHING LIMIT",
            cls: "border-[#3cc9e8]/70 bg-[#3cc9e8]/16 text-[#ddf4f9]",
          }
        : {
            text: "WITHIN BUDGET",
            cls: "border-[#39e58c]/65 bg-[#39e58c]/12 text-[#8ff5bd]",
          };

  // Arc gauge math (220-degree sweep)
  const radius = 62;
  const circumference = 2 * Math.PI * radius;
  const arcFraction = 220 / 360;
  const arcLength = circumference * arcFraction;
  const filledArc = arcLength * (clampedPct / 100);
  const pacePct = Math.min(
    100,
    Math.max(0, (overview.dayOfMonth / Math.max(1, overview.daysInMonth)) * 100)
  );

  // Oscilloscope cumulative burn SVG geometry
  const W = 540;
  const H = 205;
  const padL = 52;
  const padR = 20;
  const padT = 18;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yMaxCents = useMemo(() => {
    const peak = Math.max(
      budget * 1.15,
      cur.spendCents * 1.15,
      cur.projectedEndOfMonthCents * 1.05
    );
    const step = budget <= 75_000 ? 10_000 : 25_000;
    return Math.max(budget, Math.ceil(peak / step) * step);
  }, [budget, cur.projectedEndOfMonthCents, cur.spendCents]);

  const xForDay = (day: number) =>
    padL +
    ((day - 1) / Math.max(1, overview.daysInMonth - 1)) * plotW;
  const yForCents = (cents: number) =>
    padT + plotH - (Math.min(cents, yMaxCents) / Math.max(1, yMaxCents)) * plotH;

  const burnUpToToday = dailyBurn.filter(
    (p) => p.day <= overview.dayOfMonth
  );

  const actualPath =
    burnUpToToday.length === 0
      ? ""
      : burnUpToToday
          .map(
            (p, idx) =>
              `${idx === 0 ? "M" : "L"} ${xForDay(p.day).toFixed(1)} ${yForCents(
                p.cumulativeSpendCents
              ).toFixed(1)}`
          )
          .join(" ");

  const actualAreaPath =
    burnUpToToday.length === 0
      ? ""
      : `${actualPath} L ${xForDay(
          burnUpToToday[burnUpToToday.length - 1].day
        ).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xForDay(
          burnUpToToday[0].day
        ).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const budgetY = yForCents(budget);
  const idealStart = `${xForDay(1).toFixed(1)},${yForCents(0).toFixed(1)}`;
  const idealEnd = `${xForDay(overview.daysInMonth).toFixed(1)},${budgetY.toFixed(1)}`;

  const todayPoint = burnUpToToday[burnUpToToday.length - 1];
  const projectedY = yForCents(cur.projectedEndOfMonthCents);

  const activePoint =
    hoveredDay !== null
      ? dailyBurn.find((d) => d.day === hoveredDay) ?? null
      : null;

  const tripDays = burnUpToToday.filter((d) => d.tripCount > 0);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((frac) =>
    Math.round(yMaxCents * frac)
  );

  const handleSaveBudget = async () => {
    const val = Number(budgetDraft);
    if (!Number.isFinite(val) || val < 50) return;
    setIsSavingBudget(true);
    try {
      await onUpdateBudget(val);
      setIsEditingBudget(false);
    } finally {
      setIsSavingBudget(false);
    }
  };

  return (
    <section className="fui-zone p-4 sm:p-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3cc9e8]/16 pb-3">
        <div>
          <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.2em] text-[#5e747c]">
            <span className="h-1.5 w-1.5 bg-[#3cc9e8]" />
            <span>
              {isDoorDash
                ? "DD-01 // DOORDASH BUDGET PROXIMITY & BURN TRAJECTORY"
                : "CH-01 // MONTHLY BUDGET PROXIMITY & BURN TRAJECTORY"}
            </span>
          </div>
          <h2 className="mt-1 font-sans text-lg font-medium tracking-[0.06em] text-[#e4f6fa]">
            {series[series.length - 1]?.label ?? overview.currentMonth}{" "}
            {isDoorDash ? "DOORDASH LIMIT TELEMETRY" : "LIMIT TELEMETRY"}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`border px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-[0.16em] ${statusBadge.cls}`}
          >
            {statusBadge.text}
          </span>

          {isEditingBudget ? (
            <div className="flex items-center gap-1 border border-[#3cc9e8]/45 bg-[#060a0e] px-2 py-0.5">
              <span className="font-mono text-[10px] text-[#789198]">$</span>
              <input
                type="number"
                min={50}
                step={50}
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                className="w-20 bg-transparent font-mono text-xs text-[#ddf4f9] focus:outline-none"
                aria-label="Monthly grocery budget in dollars"
              />
              <button
                type="button"
                disabled={isSavingBudget}
                onClick={() => void handleSaveBudget()}
                className="border border-[#3cc9e8]/60 px-1.5 py-0.5 font-mono text-[9px] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a]"
              >
                SAVE
              </button>
              <button
                type="button"
                onClick={() => setIsEditingBudget(false)}
                className="px-1 font-mono text-[9px] text-[#6d848c] hover:text-[#ddf4f9]"
              >
                ✕
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                setBudgetDraft(String(Math.round(budget / 100)));
                setIsEditingBudget(true);
              }}
              className="border border-[#3cc9e8]/30 px-2.5 py-0.5 font-mono text-[9px] tracking-[0.14em] text-[#8ba5ad] transition-colors hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
              title="Edit monthly grocery budget ceiling"
            >
              LIMIT: {formatWholeDollars(budget)} / MO ✎
            </button>
          )}
        </div>
      </div>

      {/* Body Grid: Radial Proximity Gauge (Left) + Cumulative Oscilloscope Burn Chart (Right) */}
      <div className="mt-4 grid grid-cols-1 gap-5 xl:grid-cols-[245px_minmax(0,1fr)]">
        {/* Left: Precision Radial Proximity Gauge + Threshold Rail */}
        <div className="flex flex-col justify-between border border-[#3cc9e8]/14 bg-[#070b0f]/85 p-3.5">
          <div className="flex flex-col items-center">
            <div className="relative h-[150px] w-[176px]">
              <svg viewBox="0 0 160 140" className="h-full w-full">
                <defs>
                  <filter id="budgetGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="2.2" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>
                {/* Outer reference reticle */}
                <circle
                  cx="80"
                  cy="82"
                  r="70"
                  fill="none"
                  stroke="#3cc9e8"
                  strokeOpacity="0.14"
                  strokeDasharray="2 6"
                  strokeWidth="1"
                />
                {/* Track arc */}
                <circle
                  cx="80"
                  cy="82"
                  r={radius}
                  fill="none"
                  stroke="#172027"
                  strokeWidth="10"
                  strokeDasharray={`${arcLength} ${circumference}`}
                  strokeLinecap="butt"
                  transform="rotate(160 80 82)"
                />
                {/* Filled spend arc */}
                <circle
                  cx="80"
                  cy="82"
                  r={radius}
                  fill="none"
                  stroke={accentHex}
                  strokeWidth="10"
                  strokeDasharray={`${filledArc} ${circumference}`}
                  strokeLinecap="butt"
                  transform="rotate(160 80 82)"
                  filter="url(#budgetGlow)"
                />
                {/* Day-of-month expected pace tick */}
                {(() => {
                  const angleDeg = 160 + (220 * pacePct) / 100;
                  const rad = (angleDeg * Math.PI) / 180;
                  const x1 = 80 + (radius - 9) * Math.cos(rad);
                  const y1 = 82 + (radius - 9) * Math.sin(rad);
                  const x2 = 80 + (radius + 9) * Math.cos(rad);
                  const y2 = 82 + (radius + 9) * Math.sin(rad);
                  return (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#ddf4f9"
                      strokeWidth="2"
                    />
                  );
                })()}
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center pt-5 text-center">
                <div
                  className={`font-sans text-3xl font-light tracking-[0.06em] ${
                    cur.status === "over_limit" ? "chroma-red" : "chroma-teal"
                  }`}
                >
                  {pct.toFixed(1)}%
                </div>
                <div className="font-mono text-[9px] tracking-[0.16em] text-[#6d848c]">
                  OF {formatWholeDollars(budget)} LIMIT
                </div>
              </div>
            </div>

            {/* Segmented 20-cell FUI Proximity Bar */}
            <div className="mt-1 w-full">
              <div className="grid grid-cols-20 gap-[2px]">
                {Array.from({ length: 20 }, (_, i) => {
                  const cellThreshold = (i + 1) * 5;
                  const active = pct >= cellThreshold - 2.5;
                  let bg = "bg-[#172027]";
                  if (active) {
                    if (cur.status === "over_limit" && cellThreshold > 90) bg = "bg-[#ed6748]";
                    else bg = "bg-[#3cc9e8]";
                  }
                  return <span key={i} className={`h-2.5 ${bg}`} />;
                })}
              </div>
              <div className="mt-1 flex justify-between font-mono text-[8px] text-[#526870]">
                <span>$0</span>
                <span>{formatWholeDollars(budget * 0.5)}</span>
                <span className="text-[#ed6748]">{formatWholeDollars(budget)}</span>
              </div>
            </div>
          </div>

          {/* Numeric Budget Readouts */}
          <div className="mt-3 space-y-2 border-t border-[#3cc9e8]/14 pt-3 font-mono text-[10px]">
            <div className="flex items-center justify-between">
              <span className="text-[#627a82]">SPENT MTD</span>
              <span className="text-[#e4f6fa]">{formatDollars(cur.spendCents)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#627a82]">
                {cur.overageCents > 0 ? "OVER LIMIT" : "REMAINING"}
              </span>
              <span
                className={
                  cur.overageCents > 0 ? "text-[#ed6748]" : "text-[#4bd0ec]"
                }
              >
                {cur.overageCents > 0
                  ? `+${formatDollars(cur.overageCents)}`
                  : formatDollars(cur.remainingCents)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#627a82]">SAFE DAILY CAP</span>
              <span className="text-[#4bd0ec]">
                {formatDollars(cur.safeDailyAllowanceCents)}/d
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#627a82]">PACE DELTA</span>
              <span
                className={
                  cur.paceDeltaCents > 0 ? "text-[#ed6748]" : "text-[#4bd0ec]"
                }
              >
                {formatSignedDollars(cur.paceDeltaCents)}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Cumulative Daily Burn Oscilloscope Graph */}
        <div className="flex flex-col justify-between">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5 text-[#4bd0ec]">
                <span className="h-0.5 w-3 bg-[#3cc9e8]" />
                ACTUAL CUMULATIVE
              </span>
              <span className="flex items-center gap-1.5 text-[#8ba5ad]">
                <span className="h-0.5 w-3 border-t border-dashed border-[#8ba5ad]" />
                IDEAL PACE
              </span>
              <span className="flex items-center gap-1.5 text-[#ed6748]">
                <span className="h-0.5 w-3 border-t border-dashed border-[#ed6748]" />
                {formatWholeDollars(budget)} LIMIT
              </span>
            </div>
            <span className="text-[#8ba5ad]">
              DAY {overview.dayOfMonth}/{overview.daysInMonth} · PROJ{" "}
              <span
                className={
                  cur.projectedEndOfMonthCents > budget
                    ? "text-[#ed6748]"
                    : "text-[#4bd0ec]"
                }
              >
                {formatWholeDollars(cur.projectedEndOfMonthCents)}
              </span>
            </span>
          </div>

          <div className="fui-osc-grid relative border border-[#3cc9e8]/18 p-2">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="h-[215px] w-full select-none"
              role="img"
              aria-label={`Cumulative grocery spending graph versus ${formatWholeDollars(budget)} monthly budget`}
              onMouseLeave={() => setHoveredDay(null)}
            >
              <defs>
                <linearGradient id="burnAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={cur.status === "over_limit" ? "#ed6748" : "#3cc9e8"}
                    stopOpacity="0.28"
                  />
                  <stop
                    offset="100%"
                    stopColor={cur.status === "over_limit" ? "#ed6748" : "#3cc9e8"}
                    stopOpacity="0.01"
                  />
                </linearGradient>
              </defs>

              {/* Y-Axis gridlines & labels */}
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

              {/* X-Axis day labels */}
              {[1, 7, 14, 21, overview.daysInMonth].map((d) => {
                const x = xForDay(d);
                return (
                  <g key={d}>
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={padT + plotH}
                      stroke="#3cc9e8"
                      strokeOpacity="0.08"
                      strokeWidth="1"
                    />
                    <text
                      x={x}
                      y={H - 8}
                      textAnchor="middle"
                      fill="#5c747c"
                      fontSize="9"
                      fontFamily="var(--font-jetbrains-mono), monospace"
                    >
                      D{String(d).padStart(2, "0")}
                    </text>
                  </g>
                );
              })}

              {/* Ideal linear burn guide */}
              <polyline
                points={`${idealStart} ${idealEnd}`}
                fill="none"
                stroke="#8ba5ad"
                strokeOpacity="0.45"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />

              {/* $2,000 Monthly Budget Ceiling Line */}
              <line
                x1={padL}
                y1={budgetY}
                x2={W - padR}
                y2={budgetY}
                stroke="#ed6748"
                strokeWidth="1.6"
                strokeDasharray="6 4"
              />
              <rect
                x={W - padR - 108}
                y={Math.max(4, budgetY - 15)}
                width="106"
                height="13"
                fill="#1b0d0b"
                stroke="#ed6748"
                strokeOpacity="0.6"
                strokeWidth="0.8"
              />
              <text
                x={W - padR - 55}
                y={Math.max(13, budgetY - 6)}
                textAnchor="middle"
                fill="#ff9379"
                fontSize="8"
                fontFamily="var(--font-jetbrains-mono), monospace"
              >
                LIMIT {formatWholeDollars(budget)}
              </text>

              {/* Projected trajectory from today to month end */}
              {todayPoint && overview.dayOfMonth < overview.daysInMonth && (
                <line
                  x1={xForDay(todayPoint.day)}
                  y1={yForCents(todayPoint.cumulativeSpendCents)}
                  x2={xForDay(overview.daysInMonth)}
                  y2={projectedY}
                  stroke={
                    cur.projectedEndOfMonthCents > budget ? "#ed6748" : "#4bd0ec"
                  }
                  strokeWidth="1.4"
                  strokeDasharray="3 3"
                  strokeOpacity="0.8"
                />
              )}

              {/* Actual Cumulative Area & Curve */}
              {actualAreaPath && (
                <path d={actualAreaPath} fill="url(#burnAreaGrad)" />
              )}
              {actualPath && (
                <path
                  d={actualPath}
                  fill="none"
                  stroke={cur.status === "over_limit" ? "#ed6748" : "#3cc9e8"}
                  strokeWidth="2.2"
                />
              )}

              {/* Today vertical cursor */}
              {todayPoint && (
                <line
                  x1={xForDay(todayPoint.day)}
                  y1={padT}
                  x2={xForDay(todayPoint.day)}
                  y2={padT + plotH}
                  stroke="#ddf4f9"
                  strokeOpacity="0.25"
                  strokeDasharray="2 3"
                />
              )}

              {/* Trip marker nodes */}
              {tripDays.map((pt) => {
                const cx = xForDay(pt.day);
                const cy = yForCents(pt.cumulativeSpendCents);
                const isHovered = hoveredDay === pt.day;
                return (
                  <g
                    key={pt.day}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredDay(pt.day)}
                  >
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 6.5 : 4}
                      fill="#080b0e"
                      stroke={
                        pt.cumulativeSpendCents > budget ? "#ed6748" : "#3cc9e8"
                      }
                      strokeWidth="2"
                    />
                    <circle cx={cx} cy={cy} r="12" fill="transparent" />
                  </g>
                );
              })}

              {/* Current Day Terminal Marker */}
              {todayPoint && (
                <circle
                  cx={xForDay(todayPoint.day)}
                  cy={yForCents(todayPoint.cumulativeSpendCents)}
                  r="4.5"
                  fill="#ddf4f9"
                  stroke="#3cc9e8"
                  strokeWidth="1.5"
                />
              )}
            </svg>
          </div>

          {/* Interactive Hover Readout Strip */}
          <div className="mt-2 flex min-h-[34px] flex-wrap items-center justify-between gap-2 border border-[#3cc9e8]/14 bg-[#070b0f]/90 px-3 py-1.5 font-mono text-[10px]">
            {activePoint ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#4bd0ec]">{activePoint.date}</span>
                  <span className="text-[#5e747c]">|</span>
                  <span className="text-[#e4f6fa]">
                    {activePoint.stores.join(", ") || "No trips"}
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[#4bd0ec]">
                    {isDoorDash ? "ORDER" : "TRIP"} +
                    {formatDollars(activePoint.dailySpendCents)}
                  </span>
                  <span className="text-[#ddf4f9]">
                    CUM {formatDollars(activePoint.cumulativeSpendCents)} (
                    {((activePoint.cumulativeSpendCents / Math.max(1, budget)) * 100).toFixed(
                      1
                    )}
                    %)
                  </span>
                </div>
              </>
            ) : (
              <>
                <span className="text-[#5e747c]">
                  {tripDays.length > 0
                    ? isDoorDash
                      ? "HOVER ANY ORDER NODE TO INSPECT CUMULATIVE BURN"
                      : "HOVER ANY TRIP NODE TO INSPECT CUMULATIVE BURN"
                    : isDoorDash
                      ? "SYNC DOORDASH FROM GMAIL TO TRACK LIVE BURN TRAJECTORY"
                      : "UPLOAD YOUR FIRST RECEIPT THIS MONTH TO TRACK LIVE BURN TRAJECTORY"}
                </span>
                <span className="text-[#789198]">
                  {cur.tripCount} {isDoorDash ? "ORDERS" : "TRIPS"} · AVG{" "}
                  {isDoorDash ? "ORDER" : "BASKET"}{" "}
                  {formatDollars(cur.avgBasketCents)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
