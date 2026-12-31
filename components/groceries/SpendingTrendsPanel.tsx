"use client";

import { useState } from "react";
import {
  CATEGORY_META,
  type GroceryAnalyticsOverview,
  type GroceryCategory,
  type GroceryReceipt,
} from "@/lib/groceries/types";
import { formatDollars, formatWholeDollars } from "./format";

interface SpendingTrendsPanelProps {
  overview: GroceryAnalyticsOverview;
  onFilterStore?: (storeName: string) => void;
  onFilterCategoryMonth?: (category: GroceryCategory, monthYm: string) => void;
}

interface CategoryPurchaseLine {
  key: string;
  receiptId: number;
  purchaseDate: string;
  storeName: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  totalPriceCents: number;
  isOrganic: boolean;
}

export function SpendingTrendsPanel({
  overview,
  onFilterStore,
  onFilterCategoryMonth,
}: SpendingTrendsPanelProps) {
  const [selectedCategory, setSelectedCategory] =
    useState<GroceryCategory | null>(null);
  const [categoryReceiptsCache, setCategoryReceiptsCache] = useState<
    Record<string, GroceryReceipt[]>
  >({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"date" | "amount">("date");

  const currentMonthLabel =
    overview.fourMonthSeries[overview.fourMonthSeries.length - 1]?.label ??
    overview.currentMonth;
  const cacheVersion = `${overview.currentMonth}:${overview.totalReceiptsCount}:${overview.currentMonthSummary.spendCents}`;

  const handleToggleCategory = async (category: GroceryCategory) => {
    if (selectedCategory === category) {
      setSelectedCategory(null);
      return;
    }
    setSelectedCategory(category);
    const key = `${cacheVersion}:${category}`;
    if (categoryReceiptsCache[key]) return;

    setLoadingKey(key);
    try {
      const res = await fetch(
        `/api/groceries/receipts?channel=grocery&travel=exclude&month=${encodeURIComponent(
          overview.currentMonth
        )}&category=${encodeURIComponent(category)}&limit=300`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { receipts: GroceryReceipt[] };
        setCategoryReceiptsCache((prev) => ({
          ...prev,
          [key]: data.receipts ?? [],
        }));
      }
    } finally {
      setLoadingKey((prev) => (prev === key ? null : prev));
    }
  };

  const activeCacheKey = selectedCategory
    ? `${cacheVersion}:${selectedCategory}`
    : null;
  const activeCategoryReceipts = activeCacheKey
    ? categoryReceiptsCache[activeCacheKey]
    : undefined;
  const isLoadingActiveCategory =
    activeCacheKey !== null && loadingKey === activeCacheKey;

  const activePurchaseLines: CategoryPurchaseLine[] = (() => {
    if (!selectedCategory || !activeCategoryReceipts) return [];
    const lines: CategoryPurchaseLine[] = [];
    for (const r of activeCategoryReceipts) {
      if (r.items.length === 0 && selectedCategory === "other") {
        lines.push({
          key: `r-${r.id}`,
          receiptId: r.id,
          purchaseDate: r.purchaseDate,
          storeName: r.storeName,
          itemName: "(Unitemized receipt)",
          quantity: 1,
          unit: "trip",
          unitPriceCents: r.totalCents,
          totalPriceCents: r.totalCents,
          isOrganic: false,
        });
        continue;
      }
      for (const item of r.items) {
        if (item.category !== selectedCategory) continue;
        lines.push({
          key: `i-${item.id}`,
          receiptId: r.id,
          purchaseDate: r.purchaseDate,
          storeName: r.storeName,
          itemName: item.name,
          quantity: item.quantity,
          unit: item.unit,
          unitPriceCents: item.unitPriceCents,
          totalPriceCents: item.totalPriceCents,
          isOrganic: item.isOrganic,
        });
      }
    }
    return lines.sort((a, b) => {
      if (sortBy === "amount") {
        if (b.totalPriceCents !== a.totalPriceCents) {
          return b.totalPriceCents - a.totalPriceCents;
        }
        return b.purchaseDate.localeCompare(a.purchaseDate);
      }
      if (b.purchaseDate !== a.purchaseDate) {
        return b.purchaseDate.localeCompare(a.purchaseDate);
      }
      return b.totalPriceCents - a.totalPriceCents;
    });
  })();

  const activeLinesTotalCents = activePurchaseLines.reduce(
    (sum, l) => sum + l.totalPriceCents,
    0
  );
  const activeUniqueTrips = new Set(
    activePurchaseLines.map((l) => l.receiptId)
  ).size;

  const maxCategoryCents = Math.max(
    1,
    ...overview.categoryTrends.map((c) =>
      Math.max(c.currentMonthCents, c.threeMonthAvgCents)
    )
  );
  const maxWeekdaySpend = Math.max(
    1,
    ...overview.weekdayPatterns.map((w) => w.totalSpendCents)
  );

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {/* 1. Category Spend & Shift vs 3-Month Baseline */}
      <section className="fui-zone p-4">
        <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
          <div>
            <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
              SIGNAL // CATEGORY ALLOCATION & DRIFT · {currentMonthLabel}
            </div>
            <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
              SPEND BY CATEGORY VS 3-MO AVG
            </h3>
          </div>
          <span className="font-mono text-[9px] text-[#4bd0ec]">
            CLICK CATEGORY TO INSPECT
          </span>
        </div>

        {overview.categoryTrends.length === 0 ? (
          <div className="py-10 text-center font-mono text-xs text-[#5e747c]">
            NO CATEGORY TELEMETRY YET. UPLOAD A RECEIPT TO ANALYZE BASKET MIX.
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {overview.categoryTrends.map((row) => {
              const isSelected = selectedCategory === row.category;
              const curWidth = Math.min(
                100,
                (row.currentMonthCents / maxCategoryCents) * 100
              );
              const avgMarkerLeft = Math.min(
                100,
                (row.threeMonthAvgCents / maxCategoryCents) * 100
              );
              const delta = row.deltaVsThreeMonthAvgPct;
              const deltaCls =
                delta === null
                  ? "text-[#5e747c]"
                  : delta > 10
                    ? "text-[#ed6748]"
                    : delta < -10
                      ? "text-[#4bd0ec]"
                      : "text-[#8ba5ad]";

              return (
                <div
                  key={row.category}
                  className={`border transition-colors ${
                    isSelected
                      ? "border-[#3cc9e8]/60 bg-[#081219]"
                      : "border-transparent hover:border-[#3cc9e8]/25 hover:bg-[#3cc9e8]/[0.03]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void handleToggleCategory(row.category)}
                    className="w-full cursor-pointer space-y-1 p-2 text-left"
                    aria-expanded={isSelected}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 text-[9px] text-[#4bd0ec]">
                          {isSelected ? "▾" : "▸"}
                        </span>
                        <span
                          className="h-2 w-2 shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span className="text-[#ddf4f9]">{row.label}</span>
                        <span className="text-[9px] text-[#5c747c]">
                          {row.currentMonthSharePct}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className="text-[#e4f6fa]">
                          {formatDollars(row.currentMonthCents)}
                        </span>
                        <span className="hidden text-[9px] text-[#627a82] sm:inline">
                          AVG {formatWholeDollars(row.threeMonthAvgCents)}
                        </span>
                        <span className={`w-12 text-right text-[9px] ${deltaCls}`}>
                          {delta === null
                            ? "NEW"
                            : `${delta > 0 ? "+" : ""}${delta.toFixed(0)}%`}
                        </span>
                      </div>
                    </div>
                    <div className="relative h-2 bg-[#141d24]">
                      <div
                        className="h-full transition-all duration-300"
                        style={{
                          width: `${curWidth}%`,
                          backgroundColor: row.color,
                          opacity: 0.85,
                        }}
                      />
                      {row.threeMonthAvgCents > 0 && (
                        <span
                          className="absolute top-[-2px] h-3 w-[2px] bg-[#ddf4f9]/85"
                          style={{ left: `${avgMarkerLeft}%` }}
                          title={`3-Month Avg: ${formatDollars(row.threeMonthAvgCents)}`}
                        />
                      )}
                    </div>
                  </button>

                  {isSelected && (
                    <div className="border-t border-[#3cc9e8]/20 bg-[#05090d] px-3 py-2.5">
                      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px]">
                        <span className="text-[#8ba5ad]">
                          {currentMonthLabel} ·{" "}
                          <span className="text-[#ddf4f9]">
                            {activePurchaseLines.length}{" "}
                            {activePurchaseLines.length === 1 ? "ITEM" : "ITEMS"}
                          </span>{" "}
                          ACROSS {activeUniqueTrips}{" "}
                          {activeUniqueTrips === 1 ? "TRIP" : "TRIPS"} · ITEM SUM{" "}
                          <span className="text-[#4bd0ec]">
                            {formatDollars(activeLinesTotalCents)}
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setSortBy((prev) =>
                                prev === "date" ? "amount" : "date"
                              )
                            }
                            className="border border-[#3cc9e8]/25 px-1.5 py-0.5 text-[8px] text-[#8ba5ad] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                          >
                            SORT: {sortBy === "date" ? "RECENT" : "HIGHEST $"}
                          </button>
                          {onFilterCategoryMonth && (
                            <button
                              type="button"
                              onClick={() =>
                                onFilterCategoryMonth(
                                  row.category,
                                  overview.currentMonth
                                )
                              }
                              className="border border-[#3cc9e8]/45 px-1.5 py-0.5 text-[8px] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                            >
                              OPEN IN LEDGER →
                            </button>
                          )}
                        </div>
                      </div>

                      {isLoadingActiveCategory ? (
                        <div className="py-4 text-center font-mono text-[10px] text-[#6d848c]">
                          LOADING {row.label.toUpperCase()} PURCHASES...
                        </div>
                      ) : activePurchaseLines.length === 0 ? (
                        <div className="py-4 text-center font-mono text-[10px] text-[#5e747c]">
                          NO {row.label.toUpperCase()} PURCHASES RECORDED IN{" "}
                          {currentMonthLabel}.
                        </div>
                      ) : (
                        <div className="max-h-60 space-y-1 overflow-y-auto pr-1">
                          {activePurchaseLines.map((line) => (
                            <div
                              key={line.key}
                              className="flex items-center justify-between gap-2 border border-[#3cc9e8]/12 bg-[#080d12] px-2.5 py-1.5"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate font-sans text-xs text-[#e4f6fa]">
                                    {line.itemName}
                                  </span>
                                  {line.isOrganic && (
                                    <span className="border border-[#3cc9e8]/45 px-1 font-mono text-[7px] text-[#4bd0ec]">
                                      ORG
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 font-mono text-[9px] text-[#5e747c]">
                                  {line.purchaseDate} ·{" "}
                                  <span className="text-[#8ba5ad]">
                                    {line.storeName}
                                  </span>{" "}
                                  · {line.quantity} {line.unit} ×{" "}
                                  {formatDollars(line.unitPriceCents)}
                                </div>
                              </div>
                              <span className="shrink-0 font-mono text-xs text-[#ddf4f9]">
                                {formatDollars(line.totalPriceCents)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            <div className="pt-1 font-mono text-[8px] tracking-[0.14em] text-[#526870]">
              WHITE VERTICAL TICK = 3-MONTH MONTHLY AVERAGE BASELINE
            </div>
          </div>
        )}
      </section>

      {/* 2. Store Comparison Telemetry */}
      <section className="fui-zone p-4">
        <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
          <div>
            <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
              MERCHANT // BASKET & FREQUENCY COMPARISON
            </div>
            <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
              STORE SPEND TELEMETRY (4-MO WINDOW)
            </h3>
          </div>
          <span className="font-mono text-[9px] text-[#4bd0ec]">
            {overview.storeTelemetry.length} STORES
          </span>
        </div>

        {overview.storeTelemetry.length === 0 ? (
          <div className="py-10 text-center font-mono text-xs text-[#5e747c]">
            NO STORE RECORDS YET.
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {overview.storeTelemetry.slice(0, 6).map((store) => (
              <div
                key={store.normalizedStore}
                className="border border-[#3cc9e8]/14 bg-[#070b0f]/85 p-2.5 transition-colors hover:border-[#3cc9e8]/45"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onFilterStore?.(store.storeName)}
                      className="font-sans text-sm font-medium text-[#e4f6fa] hover:text-[#4bd0ec]"
                    >
                      {store.storeName}
                    </button>
                    <span className="border border-[#3cc9e8]/25 px-1.5 py-0.5 font-mono text-[8px] text-[#7ea0aa]">
                      {store.tripCount} TRIPS
                    </span>
                  </div>
                  <div className="font-mono text-xs text-[#ddf4f9]">
                    {formatDollars(store.totalSpendCents)}{" "}
                    <span className="text-[10px] text-[#5e747c]">
                      ({store.sharePct}%)
                    </span>
                  </div>
                </div>

                <div className="mt-2 h-1.5 bg-[#152028]">
                  <div
                    className="h-full bg-[#3cc9e8]"
                    style={{ width: `${Math.min(100, store.sharePct)}%` }}
                  />
                </div>

                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] text-[#6d848c]">
                  <span>
                    AVG BASKET:{" "}
                    <span className="text-[#c8dce2]">
                      {formatDollars(store.avgBasketCents)}
                    </span>
                  </span>
                  <span>
                    THIS MONTH:{" "}
                    <span className="text-[#4bd0ec]">
                      {formatDollars(store.currentMonthSpendCents)}
                    </span>
                  </span>
                  <span>LAST: {store.lastVisitDate}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Top 10 Purchased Items by Total Spend */}
      <section className="fui-zone p-4">
        <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
          <div>
            <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
              RANKING // TOP 10 BY DOLLAR SPEND
            </div>
            <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
              TOP PURCHASED ITEMS
            </h3>
          </div>
          <span className="font-mono text-[9px] text-[#4bd0ec]">
            TOP 10 BY $
          </span>
        </div>

        {overview.recurringItems.length === 0 ? (
          <div className="py-10 text-center font-mono text-xs text-[#5e747c]">
            TOP PURCHASED ITEMS APPEAR ONCE RECEIPTS ARE RECORDED.
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            {(() => {
              const topItems = overview.recurringItems.slice(0, 10);
              const maxItemSpend = Math.max(
                1,
                ...topItems.map((item) => item.totalSpendCents)
              );
              return (
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#3cc9e8]/20 font-mono text-[8px] tracking-[0.16em] text-[#627a82]">
                      <th className="w-7 py-1.5 pr-2">#</th>
                      <th className="py-1.5 pr-2">ITEM</th>
                      <th className="px-2 py-1.5">TRIPS</th>
                      <th className="hidden w-24 px-2 py-1.5 sm:table-cell">
                        RELATIVE
                      </th>
                      <th className="py-1.5 pl-2 text-right">TOTAL SPEND</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#3cc9e8]/10 font-mono text-[10px]">
                    {topItems.map((it, idx) => {
                      const barPct = Math.min(
                        100,
                        (it.totalSpendCents / maxItemSpend) * 100
                      );
                      const showVariants =
                        it.variants &&
                        it.variants.length > 1;
                      return (
                        <tr
                          key={it.normalizedName}
                          className="hover:bg-[#3cc9e8]/[0.04]"
                        >
                          <td className="py-2 pr-2 text-[#5e747c]">
                            {String(idx + 1).padStart(2, "0")}
                          </td>
                          <td className="py-2 pr-2">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="h-1.5 w-1.5 shrink-0"
                                style={{
                                  backgroundColor:
                                    CATEGORY_META[it.category].color,
                                }}
                              />
                              <span className="font-sans text-xs text-[#e4f6fa]">
                                {it.name}
                              </span>
                            </div>
                            {showVariants && (
                              <div className="mt-0.5 truncate max-w-[260px] text-[8px] text-[#5e747c]">
                                {it.variants.slice(0, 4).join(" · ")}
                                {it.variants.length > 4
                                  ? ` +${it.variants.length - 4}`
                                  : ""}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-[#4bd0ec]">
                            {it.purchaseCount}×
                          </td>
                          <td className="hidden px-2 py-2 sm:table-cell">
                            <div className="h-1.5 w-full bg-[#152028]">
                              <div
                                className="h-full bg-[#3cc9e8]"
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold text-[#ddf4f9]">
                            {formatDollars(it.totalSpendCents)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              );
            })()}
          </div>
        )}
      </section>

      {/* 4. Weekday Shopping Cadence Spectrum */}
      <section className="fui-zone flex flex-col justify-between p-4">
        <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
          <div>
            <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
              CADENCE // SHOPPING DAY SPECTRUM
            </div>
            <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
              SPEND & BASKET BY DAY OF WEEK
            </h3>
          </div>
          <span className="font-mono text-[9px] text-[#4bd0ec]">
            7-CH SIGNAL
          </span>
        </div>

        <div className="mt-4 grid grid-cols-7 gap-2">
          {overview.weekdayPatterns.map((day) => {
            const level =
              day.totalSpendCents === 0
                ? 0
                : Math.max(
                    1,
                    Math.min(
                      8,
                      Math.round((day.totalSpendCents / maxWeekdaySpend) * 8)
                    )
                  );
            const isWeekend = day.weekdayIndex === 0 || day.weekdayIndex === 6;
            return (
              <div
                key={day.label}
                className="flex flex-col items-center gap-1"
                title={`${day.label}: ${day.tripCount} trips · ${formatDollars(
                  day.totalSpendCents
                )} total · Avg ${formatDollars(day.avgBasketCents)}`}
              >
                <span className="font-mono text-[9px] text-[#8ba5ad]">
                  {day.tripCount > 0 ? `${day.tripCount}×` : "·"}
                </span>
                <div className="flex w-full flex-col gap-1">
                  {[8, 7, 6, 5, 4, 3, 2, 1].map((slot) => {
                    const active = slot <= level;
                    let cls = "bg-[#152027]";
                    if (active) {
                      if (slot >= 7) cls = "bg-[#ddf4f9]";
                      else if (isWeekend) cls = "bg-[#4bd0ec]";
                      else cls = "bg-[#3cc9e8]/75";
                    }
                    return (
                      <span
                        key={slot}
                        className={`h-2.5 w-full transition-colors ${cls}`}
                      />
                    );
                  })}
                </div>
                <span className="mt-1 font-mono text-[9px] tracking-[0.12em] text-[#ddf4f9]">
                  {day.label}
                </span>
                <span className="font-mono text-[8px] text-[#5e747c]">
                  {day.avgBasketCents > 0
                    ? formatWholeDollars(day.avgBasketCents)
                    : "$0"}
                </span>
              </div>
            );
          })}
        </div>

        {/* Buying Insights Footer */}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#3cc9e8]/14 pt-3 font-mono text-[10px]">
          <div className="border border-[#3cc9e8]/14 bg-[#070b0f]/85 p-2.5">
            <div className="text-[8px] tracking-[0.16em] text-[#5e747c]">
              ORGANIC SHARE (MTD)
            </div>
            <div className="mt-0.5 text-sm text-[#4bd0ec]">
              {overview.currentMonthSummary.organicSpendPct}%
            </div>
          </div>
          <div className="border border-[#3cc9e8]/14 bg-[#070b0f]/85 p-2.5">
            <div className="text-[8px] tracking-[0.16em] text-[#5e747c]">
              DISCOUNTS CAPTURED (MTD)
            </div>
            <div className="mt-0.5 text-sm text-[#4bd0ec]">
              {formatDollars(overview.currentMonthSummary.savingsCapturedCents)}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
