import {
  DEFAULT_GROCERY_TIMEZONE,
  getGroceryDb,
  getGrocerySetting,
  getMonthlyBudgetCents,
  listReceipts,
} from "./db";
import { resolveTopItemGroup } from "./item-grouping";
import {
  CATEGORY_META,
  GROCERY_CATEGORIES,
  type CategoryTrendRow,
  type DailyBurnPoint,
  type GroceryAnalyticsOverview,
  type GroceryCategory,
  type GroceryReceipt,
  type ItemTrendRow,
  type MonthlyBudgetSnapshot,
  type StoreTelemetryRow,
  type WeekdayPatternRow,
} from "./types";

const MONTH_SHORT_NAMES = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

const WEEKDAY_LABELS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export function getZonedToday(timezone: string): {
  date: string;
  year: number;
  month: number; // 1..12
  day: number;
} {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = Number(parts.find((p) => p.type === "year")?.value ?? now.getFullYear());
    const month = Number(parts.find((p) => p.type === "month")?.value ?? now.getMonth() + 1);
    const day = Number(parts.find((p) => p.type === "day")?.value ?? now.getDate());
    return {
      date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      year,
      month,
      day,
    };
  } catch {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    return {
      date: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      year,
      month,
      day,
    };
  }
}

export function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number; ym: string; label: string; shortLabel: string } {
  const totalMonths = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(totalMonths / 12);
  const nextMonth = ((totalMonths % 12) + 12) % 12 + 1;
  const shortLabel = MONTH_SHORT_NAMES[nextMonth - 1] ?? "UNK";
  return {
    year: nextYear,
    month: nextMonth,
    ym: `${nextYear}-${String(nextMonth).padStart(2, "0")}`,
    label: `${shortLabel} ${nextYear}`,
    shortLabel,
  };
}

export function daysInYearMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function buildMonthSnapshot(
  ym: string,
  label: string,
  shortLabel: string,
  isCurrentMonth: boolean,
  budgetCents: number,
  receipts: GroceryReceipt[]
): MonthlyBudgetSnapshot {
  const monthReceipts = receipts.filter((r) => r.purchaseMonth === ym);
  const spendCents = monthReceipts.reduce((sum, r) => sum + r.totalCents, 0);
  const tripCount = monthReceipts.length;
  const itemCount = monthReceipts.reduce(
    (sum, r) => sum + (r.items.length || r.itemCount),
    0
  );
  const categoryTotals: Partial<Record<GroceryCategory, number>> = {};

  for (const r of monthReceipts) {
    if (r.items.length === 0) {
      categoryTotals.other = (categoryTotals.other ?? 0) + r.totalCents;
      continue;
    }
    const itemsTotal = r.items.reduce((s, i) => s + i.totalPriceCents, 0);
    const scale = itemsTotal > 0 ? r.totalCents / itemsTotal : 1;
    for (const item of r.items) {
      const weighted = Math.round(item.totalPriceCents * scale);
      categoryTotals[item.category] =
        (categoryTotals[item.category] ?? 0) + weighted;
    }
  }

  return {
    month: ym,
    label,
    shortLabel,
    isCurrentMonth,
    budgetCents,
    spendCents,
    varianceCents: spendCents - budgetCents,
    remainingCents: Math.max(0, budgetCents - spendCents),
    overageCents: Math.max(0, spendCents - budgetCents),
    utilizationPct:
      budgetCents > 0 ? Number(((spendCents / budgetCents) * 100).toFixed(1)) : 0,
    tripCount,
    itemCount,
    avgBasketCents: tripCount > 0 ? Math.round(spendCents / tripCount) : 0,
    categoryTotals,
  };
}

export function buildGroceryAnalyticsOverview(): GroceryAnalyticsOverview {
  // Ensure DB initialized
  getGroceryDb();

  const timezone = getGrocerySetting("timezone") || DEFAULT_GROCERY_TIMEZONE;
  const today = getZonedToday(timezone);
  const currentMonthMeta = shiftYearMonth(today.year, today.month, 0);
  const daysInMonth = daysInYearMonth(today.year, today.month);
  const daysRemaining = Math.max(0, daysInMonth - today.day);
  const monthlyBudgetCents = getMonthlyBudgetCents();

  const allReceipts = listReceipts({ limit: 500 });
  const hasDemoData = allReceipts.some((r) => r.isDemo);

  // Build past 3 completed months + current month
  const pastThreeMonthMetas = [
    shiftYearMonth(today.year, today.month, -3),
    shiftYearMonth(today.year, today.month, -2),
    shiftYearMonth(today.year, today.month, -1),
  ];
  const pastThreeMonths = pastThreeMonthMetas.map((m) =>
    buildMonthSnapshot(
      m.ym,
      m.label,
      m.shortLabel,
      false,
      monthlyBudgetCents,
      allReceipts
    )
  );
  const currentSnapshot = buildMonthSnapshot(
    currentMonthMeta.ym,
    currentMonthMeta.label,
    currentMonthMeta.shortLabel,
    true,
    monthlyBudgetCents,
    allReceipts
  );
  const fourMonthSeries = [...pastThreeMonths, currentSnapshot];

  // Current month daily cumulative burn series (day 1 .. daysInMonth)
  const currentMonthReceipts = allReceipts.filter(
    (r) => r.purchaseMonth === currentMonthMeta.ym
  );
  const dailyMap = new Map<
    number,
    { spendCents: number; tripCount: number; stores: Set<string> }
  >();
  for (const r of currentMonthReceipts) {
    const day = Number(r.purchaseDate.slice(8, 10));
    if (!Number.isFinite(day) || day < 1 || day > 31) continue;
    const entry = dailyMap.get(day) ?? {
      spendCents: 0,
      tripCount: 0,
      stores: new Set<string>(),
    };
    entry.spendCents += r.totalCents;
    entry.tripCount += 1;
    entry.stores.add(r.storeName);
    dailyMap.set(day, entry);
  }

  let runningSpend = 0;
  const currentMonthDailyBurn: DailyBurnPoint[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const info = dailyMap.get(day);
    const dailySpendCents = info?.spendCents ?? 0;
    runningSpend += dailySpendCents;
    currentMonthDailyBurn.push({
      day,
      date: `${currentMonthMeta.ym}-${String(day).padStart(2, "0")}`,
      dailySpendCents,
      cumulativeSpendCents: runningSpend,
      idealPaceCents: Math.round((monthlyBudgetCents * day) / daysInMonth),
      tripCount: info?.tripCount ?? 0,
      stores: info ? Array.from(info.stores) : [],
    });
  }

  // Current month pace & projections
  const currentSpend = currentSnapshot.spendCents;
  const paceExpectedCents = Math.round(
    (monthlyBudgetCents * today.day) / daysInMonth
  );
  const paceDeltaCents = currentSpend - paceExpectedCents;
  const projectedEndOfMonthCents =
    today.day > 0
      ? Math.round((currentSpend / today.day) * daysInMonth)
      : currentSpend;
  const remainingCents = Math.max(0, monthlyBudgetCents - currentSpend);
  const overageCents = Math.max(0, currentSpend - monthlyBudgetCents);
  const safeDailyAllowanceCents =
    daysRemaining > 0 ? Math.round(remainingCents / daysRemaining) : remainingCents;

  const savingsCapturedCents = currentMonthReceipts.reduce(
    (sum, r) =>
      sum +
      r.discountCents +
      r.items.reduce((s, i) => s + (i.discountCents || 0), 0),
    0
  );

  let currentItemsSpend = 0;
  let currentOrganicSpend = 0;
  for (const r of currentMonthReceipts) {
    for (const item of r.items) {
      currentItemsSpend += item.totalPriceCents;
      if (item.isOrganic) currentOrganicSpend += item.totalPriceCents;
    }
  }
  const organicSpendPct =
    currentItemsSpend > 0
      ? Number(((currentOrganicSpend / currentItemsSpend) * 100).toFixed(1))
      : 0;

  let status: "on_track" | "caution" | "over_limit" = "on_track";
  if (currentSpend > monthlyBudgetCents) {
    status = "over_limit";
  } else if (
    currentSnapshot.utilizationPct >= 85 ||
    projectedEndOfMonthCents > monthlyBudgetCents * 1.05
  ) {
    status = "caution";
  }

  // Past 3-month summary
  const threeMonthTotalSpend = pastThreeMonths.reduce(
    (sum, m) => sum + m.spendCents,
    0
  );
  const threeMonthTotalBudget = monthlyBudgetCents * 3;
  const threeMonthTrips = pastThreeMonths.reduce((sum, m) => sum + m.tripCount, 0);
  const monthsUnderBudget = pastThreeMonths.filter(
    (m) => m.spendCents <= m.budgetCents
  ).length;

  // Category trends (current month vs past 3-month monthly average)
  const windowMonthSet = new Set(fourMonthSeries.map((m) => m.month));
  const windowReceipts = allReceipts.filter((r) =>
    windowMonthSet.has(r.purchaseMonth)
  );
  const categoryItemCounts = new Map<GroceryCategory, number>();
  for (const r of windowReceipts) {
    for (const item of r.items) {
      categoryItemCounts.set(
        item.category,
        (categoryItemCounts.get(item.category) ?? 0) + 1
      );
    }
  }

  const categoryTrends: CategoryTrendRow[] = GROCERY_CATEGORIES.map((cat) => {
    const currentCents = currentSnapshot.categoryTotals[cat] ?? 0;
    const past3Total = pastThreeMonths.reduce(
      (sum, m) => sum + (m.categoryTotals[cat] ?? 0),
      0
    );
    const past3Avg = Math.round(past3Total / 3);
    const delta =
      past3Avg > 0
        ? Number((((currentCents - past3Avg) / past3Avg) * 100).toFixed(1))
        : null;
    const share =
      currentSpend > 0
        ? Number(((currentCents / currentSpend) * 100).toFixed(1))
        : 0;
    return {
      category: cat,
      label: CATEGORY_META[cat].label,
      color: CATEGORY_META[cat].color,
      currentMonthCents: currentCents,
      currentMonthSharePct: share,
      threeMonthAvgCents: past3Avg,
      threeMonthTotalCents: past3Total,
      deltaVsThreeMonthAvgPct: delta,
      itemCount: categoryItemCounts.get(cat) ?? 0,
    };
  })
    .filter((c) => c.currentMonthCents > 0 || c.threeMonthTotalCents > 0)
    .sort(
      (a, b) =>
        b.currentMonthCents +
        b.threeMonthTotalCents -
        (a.currentMonthCents + a.threeMonthTotalCents)
    );

  // Store telemetry across the 4-month active window (or all receipts if none in window)
  const storeScope = windowReceipts.length > 0 ? windowReceipts : allReceipts;
  const totalScopeSpend = storeScope.reduce((s, r) => s + r.totalCents, 0);
  const storeMap = new Map<
    string,
    {
      storeName: string;
      tripCount: number;
      totalSpendCents: number;
      lastVisitDate: string;
      currentMonthSpendCents: number;
    }
  >();

  for (const r of storeScope) {
    const existing = storeMap.get(r.normalizedStore);
    if (!existing) {
      storeMap.set(r.normalizedStore, {
        storeName: r.storeName,
        tripCount: 1,
        totalSpendCents: r.totalCents,
        lastVisitDate: r.purchaseDate,
        currentMonthSpendCents:
          r.purchaseMonth === currentMonthMeta.ym ? r.totalCents : 0,
      });
    } else {
      existing.tripCount += 1;
      existing.totalSpendCents += r.totalCents;
      if (r.purchaseDate > existing.lastVisitDate) {
        existing.lastVisitDate = r.purchaseDate;
        existing.storeName = r.storeName;
      }
      if (r.purchaseMonth === currentMonthMeta.ym) {
        existing.currentMonthSpendCents += r.totalCents;
      }
    }
  }

  const storeTelemetry: StoreTelemetryRow[] = Array.from(storeMap.entries())
    .map(([normalizedStore, data]) => ({
      storeName: data.storeName,
      normalizedStore,
      tripCount: data.tripCount,
      totalSpendCents: data.totalSpendCents,
      avgBasketCents: Math.round(data.totalSpendCents / data.tripCount),
      sharePct:
        totalScopeSpend > 0
          ? Number(((data.totalSpendCents / totalScopeSpend) * 100).toFixed(1))
          : 0,
      lastVisitDate: data.lastVisitDate,
      currentMonthSpendCents: data.currentMonthSpendCents,
    }))
    .sort((a, b) => b.totalSpendCents - a.totalSpendCents);

  // Top purchased items ranked by total dollar spend (grouping raw animal cuts while keeping processed products distinct)
  const itemTracker = new Map<
    string,
    {
      name: string;
      category: GroceryCategory;
      variants: Set<string>;
      observations: Array<{ date: string; unitPriceCents: number; totalCents: number; qty: number }>;
    }
  >();

  for (const r of allReceipts) {
    for (const item of r.items) {
      if (!item.normalizedName) continue;
      const group = resolveTopItemGroup(item.name, item.category);
      const entry = itemTracker.get(group.groupKey) ?? {
        name: group.displayName,
        category: item.category,
        variants: new Set<string>(),
        observations: [],
      };
      if (group.isAnimalCutGroup) {
        entry.category = "meat_seafood";
      }
      entry.variants.add(item.name);
      entry.observations.push({
        date: r.purchaseDate,
        unitPriceCents: item.unitPriceCents,
        totalCents: item.totalPriceCents,
        qty: item.quantity,
      });
      itemTracker.set(group.groupKey, entry);
    }
  }

  const recurringItems: ItemTrendRow[] = Array.from(itemTracker.entries())
    .map(([normalizedName, entry]) => {
      const sorted = [...entry.observations].sort((a, b) =>
        a.date.localeCompare(b.date)
      );
      const first = sorted[0];
      const latest = sorted[sorted.length - 1];
      const totalSpendCents = sorted.reduce((s, o) => s + o.totalCents, 0);
      const totalQuantity = Number(
        sorted.reduce((s, o) => s + o.qty, 0).toFixed(2)
      );
      const avgUnitPriceCents = Math.round(
        sorted.reduce((s, o) => s + o.unitPriceCents, 0) / sorted.length
      );
      const priceChangePct =
        sorted.length >= 2 && first.unitPriceCents > 0
          ? Number(
              (
                ((latest.unitPriceCents - first.unitPriceCents) /
                  first.unitPriceCents) *
                100
              ).toFixed(1)
            )
          : null;
      return {
        name: entry.name,
        normalizedName,
        category: entry.category,
        purchaseCount: sorted.length,
        totalQuantity,
        totalSpendCents,
        avgUnitPriceCents,
        latestUnitPriceCents: latest.unitPriceCents,
        firstUnitPriceCents: first.unitPriceCents,
        priceChangePct,
        lastPurchasedDate: latest.date,
        variants: Array.from(entry.variants).sort((a, b) => a.localeCompare(b)),
      };
    })
    .sort((a, b) => {
      if (b.totalSpendCents !== a.totalSpendCents) {
        return b.totalSpendCents - a.totalSpendCents;
      }
      return b.purchaseCount - a.purchaseCount;
    })
    .slice(0, 10);

  // Day-of-week shopping cadence
  const weekdayBuckets = WEEKDAY_LABELS.map((label, idx) => ({
    weekdayIndex: idx,
    label,
    tripCount: 0,
    totalSpendCents: 0,
  }));

  for (const r of storeScope) {
    const [y, m, d] = r.purchaseDate.split("-").map(Number);
    if (!y || !m || !d) continue;
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    weekdayBuckets[dow].tripCount += 1;
    weekdayBuckets[dow].totalSpendCents += r.totalCents;
  }

  const weekdayPatterns: WeekdayPatternRow[] = weekdayBuckets.map((b) => ({
    ...b,
    avgBasketCents:
      b.tripCount > 0 ? Math.round(b.totalSpendCents / b.tripCount) : 0,
  }));

  return {
    timezone,
    todayDate: today.date,
    currentMonth: currentMonthMeta.ym,
    dayOfMonth: today.day,
    daysInMonth,
    daysRemaining,
    monthlyBudgetCents,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash",
    hasDemoData,
    totalReceiptsCount: allReceipts.length,
    currentMonthSummary: {
      spendCents: currentSpend,
      remainingCents,
      overageCents,
      utilizationPct: currentSnapshot.utilizationPct,
      paceExpectedCents,
      paceDeltaCents,
      projectedEndOfMonthCents,
      safeDailyAllowanceCents,
      tripCount: currentSnapshot.tripCount,
      itemCount: currentSnapshot.itemCount,
      avgBasketCents: currentSnapshot.avgBasketCents,
      savingsCapturedCents,
      organicSpendPct,
      status,
    },
    currentMonthDailyBurn,
    pastThreeMonths,
    fourMonthSeries,
    threeMonthSummary: {
      totalBudgetCents: threeMonthTotalBudget,
      totalSpendCents: threeMonthTotalSpend,
      avgMonthlySpendCents: Math.round(threeMonthTotalSpend / 3),
      netVarianceCents: threeMonthTotalSpend - threeMonthTotalBudget,
      monthsUnderBudget,
      avgBasketCents:
        threeMonthTrips > 0 ? Math.round(threeMonthTotalSpend / threeMonthTrips) : 0,
      totalTrips: threeMonthTrips,
    },
    categoryTrends,
    storeTelemetry,
    recurringItems,
    weekdayPatterns,
    recentReceipts: allReceipts.slice(0, 12),
  };
}
