import {
  DEFAULT_GROCERY_TIMEZONE,
  getDoorDashBudgetCents,
  getGroceryDb,
  getGrocerySetting,
  getMonthlyBudgetCents,
  listReceipts,
} from "./db";
import { getGmailConnectionStatus } from "./doordash-gmail";
import { getDoorDashInboundStatus } from "./doordash-inbound";
import { resolveTopItemGroup } from "./item-grouping";
import {
  CATEGORY_META,
  GROCERY_CATEGORIES,
  type CategoryTrendRow,
  type DailyBurnPoint,
  type DoorDashAnalyticsSection,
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
    const year = Number(
      parts.find((p) => p.type === "year")?.value ?? now.getFullYear()
    );
    const month = Number(
      parts.find((p) => p.type === "month")?.value ?? now.getMonth() + 1
    );
    const day = Number(
      parts.find((p) => p.type === "day")?.value ?? now.getDate()
    );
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
  const nextMonth = (((totalMonths % 12) + 12) % 12) + 1;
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

function buildDailyBurnSeries(
  currentMonthYm: string,
  daysInMonth: number,
  budgetCents: number,
  currentMonthReceipts: GroceryReceipt[]
): DailyBurnPoint[] {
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
  const points: DailyBurnPoint[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const info = dailyMap.get(day);
    const dailySpendCents = info?.spendCents ?? 0;
    runningSpend += dailySpendCents;
    points.push({
      day,
      date: `${currentMonthYm}-${String(day).padStart(2, "0")}`,
      dailySpendCents,
      cumulativeSpendCents: runningSpend,
      idealPaceCents: Math.round((budgetCents * day) / daysInMonth),
      tripCount: info?.tripCount ?? 0,
      stores: info ? Array.from(info.stores) : [],
    });
  }
  return points;
}

function buildStoreTelemetry(
  scopeReceipts: GroceryReceipt[],
  currentMonthYm: string
): StoreTelemetryRow[] {
  const totalScopeSpend = scopeReceipts.reduce((s, r) => s + r.totalCents, 0);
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

  for (const r of scopeReceipts) {
    const existing = storeMap.get(r.normalizedStore);
    if (!existing) {
      storeMap.set(r.normalizedStore, {
        storeName: r.storeName,
        tripCount: 1,
        totalSpendCents: r.totalCents,
        lastVisitDate: r.purchaseDate,
        currentMonthSpendCents:
          r.purchaseMonth === currentMonthYm ? r.totalCents : 0,
      });
    } else {
      existing.tripCount += 1;
      existing.totalSpendCents += r.totalCents;
      if (r.purchaseDate > existing.lastVisitDate) {
        existing.lastVisitDate = r.purchaseDate;
        existing.storeName = r.storeName;
      }
      if (r.purchaseMonth === currentMonthYm) {
        existing.currentMonthSpendCents += r.totalCents;
      }
    }
  }

  return Array.from(storeMap.entries())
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
}

function buildTopItems(
  receipts: GroceryReceipt[],
  groupAnimalCuts: boolean
): ItemTrendRow[] {
  const itemTracker = new Map<
    string,
    {
      name: string;
      category: GroceryCategory;
      variants: Set<string>;
      observations: Array<{
        date: string;
        unitPriceCents: number;
        totalCents: number;
        qty: number;
      }>;
    }
  >();

  for (const r of receipts) {
    for (const item of r.items) {
      if (!item.normalizedName) continue;
      const group = groupAnimalCuts
        ? resolveTopItemGroup(item.name, item.category)
        : {
            groupKey: item.normalizedName,
            displayName: item.name,
            isAnimalCutGroup: false,
          };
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

  return Array.from(itemTracker.entries())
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
}

function buildWeekdayPatterns(receipts: GroceryReceipt[]): WeekdayPatternRow[] {
  const buckets = WEEKDAY_LABELS.map((label, idx) => ({
    weekdayIndex: idx,
    label,
    tripCount: 0,
    totalSpendCents: 0,
  }));

  for (const r of receipts) {
    const [y, m, d] = r.purchaseDate.split("-").map(Number);
    if (!y || !m || !d) continue;
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    buckets[dow].tripCount += 1;
    buckets[dow].totalSpendCents += r.totalCents;
  }

  return buckets.map((b) => ({
    ...b,
    avgBasketCents:
      b.tripCount > 0 ? Math.round(b.totalSpendCents / b.tripCount) : 0,
  }));
}

function computeBudgetStatus(
  spendCents: number,
  budgetCents: number,
  utilizationPct: number,
  projectedEndOfMonthCents: number
): "on_track" | "caution" | "over_limit" {
  if (spendCents > budgetCents) return "over_limit";
  if (utilizationPct >= 85 || projectedEndOfMonthCents > budgetCents * 1.05) {
    return "caution";
  }
  return "on_track";
}

export function buildGroceryAnalyticsOverview(): GroceryAnalyticsOverview {
  getGroceryDb();

  const timezone = getGrocerySetting("timezone") || DEFAULT_GROCERY_TIMEZONE;
  const today = getZonedToday(timezone);
  const currentMonthMeta = shiftYearMonth(today.year, today.month, 0);
  const daysInMonth = daysInYearMonth(today.year, today.month);
  const daysRemaining = Math.max(0, daysInMonth - today.day);
  const monthlyBudgetCents = getMonthlyBudgetCents();
  const doordashBudgetCents = getDoorDashBudgetCents();

  const allReceipts = listReceipts({ limit: 500 });
  const groceryReceipts = allReceipts.filter(
    (r) => r.channel === "grocery" && !r.isTravel
  );
  const allDoordashReceipts = allReceipts.filter(
    (r) => r.channel === "doordash"
  );
  const doordashReceipts = allDoordashReceipts.filter((r) => !r.isTravel);
  const travelDoordashReceipts = allDoordashReceipts.filter((r) => r.isTravel);
  const hasDemoData = allReceipts.some((r) => r.isDemo);

  const pastThreeMonthMetas = [
    shiftYearMonth(today.year, today.month, -3),
    shiftYearMonth(today.year, today.month, -2),
    shiftYearMonth(today.year, today.month, -1),
  ];

  // === GROCERIES ANALYTICS ($2,100/mo budget) ===
  const pastThreeMonths = pastThreeMonthMetas.map((m) =>
    buildMonthSnapshot(
      m.ym,
      m.label,
      m.shortLabel,
      false,
      monthlyBudgetCents,
      groceryReceipts
    )
  );
  const currentSnapshot = buildMonthSnapshot(
    currentMonthMeta.ym,
    currentMonthMeta.label,
    currentMonthMeta.shortLabel,
    true,
    monthlyBudgetCents,
    groceryReceipts
  );
  const fourMonthSeries = [...pastThreeMonths, currentSnapshot];

  const currentMonthReceipts = groceryReceipts.filter(
    (r) => r.purchaseMonth === currentMonthMeta.ym
  );
  const currentMonthDailyBurn = buildDailyBurnSeries(
    currentMonthMeta.ym,
    daysInMonth,
    monthlyBudgetCents,
    currentMonthReceipts
  );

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
    daysRemaining > 0
      ? Math.round(remainingCents / daysRemaining)
      : remainingCents;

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

  const status = computeBudgetStatus(
    currentSpend,
    monthlyBudgetCents,
    currentSnapshot.utilizationPct,
    projectedEndOfMonthCents
  );

  const threeMonthTotalSpend = pastThreeMonths.reduce(
    (sum, m) => sum + m.spendCents,
    0
  );
  const threeMonthTotalBudget = monthlyBudgetCents * 3;
  const threeMonthTrips = pastThreeMonths.reduce((sum, m) => sum + m.tripCount, 0);
  const monthsUnderBudget = pastThreeMonths.filter(
    (m) => m.spendCents <= m.budgetCents
  ).length;

  const windowMonthSet = new Set(fourMonthSeries.map((m) => m.month));
  const windowGroceryReceipts = groceryReceipts.filter((r) =>
    windowMonthSet.has(r.purchaseMonth)
  );
  const categoryItemCounts = new Map<GroceryCategory, number>();
  for (const r of windowGroceryReceipts) {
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

  const groceryStoreScope =
    windowGroceryReceipts.length > 0 ? windowGroceryReceipts : groceryReceipts;

  // === DOORDASH ANALYTICS ($500/mo budget) ===
  const ddPastThreeMonths = pastThreeMonthMetas.map((m) =>
    buildMonthSnapshot(
      m.ym,
      m.label,
      m.shortLabel,
      false,
      doordashBudgetCents,
      doordashReceipts
    )
  );
  const ddCurrentSnapshot = buildMonthSnapshot(
    currentMonthMeta.ym,
    currentMonthMeta.label,
    currentMonthMeta.shortLabel,
    true,
    doordashBudgetCents,
    doordashReceipts
  );
  const ddFourMonthSeries = [...ddPastThreeMonths, ddCurrentSnapshot];
  const ddCurrentMonthOrders = doordashReceipts.filter(
    (r) => r.purchaseMonth === currentMonthMeta.ym
  );
  const ddDailyBurn = buildDailyBurnSeries(
    currentMonthMeta.ym,
    daysInMonth,
    doordashBudgetCents,
    ddCurrentMonthOrders
  );

  const ddCurrentSpend = ddCurrentSnapshot.spendCents;
  const ddPaceExpected = Math.round(
    (doordashBudgetCents * today.day) / daysInMonth
  );
  const ddPaceDelta = ddCurrentSpend - ddPaceExpected;
  const ddProjected =
    today.day > 0
      ? Math.round((ddCurrentSpend / today.day) * daysInMonth)
      : ddCurrentSpend;
  const ddRemaining = Math.max(0, doordashBudgetCents - ddCurrentSpend);
  const ddOverage = Math.max(0, ddCurrentSpend - doordashBudgetCents);
  const ddSafeDaily =
    daysRemaining > 0 ? Math.round(ddRemaining / daysRemaining) : ddRemaining;

  const ddFoodSubtotal = ddCurrentMonthOrders.reduce(
    (s, r) => s + r.subtotalCents,
    0
  );
  const ddDeliveryFees = ddCurrentMonthOrders.reduce(
    (s, r) => s + r.deliveryFeeCents,
    0
  );
  const ddServiceFees = ddCurrentMonthOrders.reduce(
    (s, r) => s + r.serviceFeeCents,
    0
  );
  const ddTips = ddCurrentMonthOrders.reduce((s, r) => s + r.tipCents, 0);
  const ddTotalOverhead = ddDeliveryFees + ddServiceFees + ddTips;
  const ddOverheadPct =
    ddCurrentSpend > 0
      ? Number(((ddTotalOverhead / ddCurrentSpend) * 100).toFixed(1))
      : 0;
  const ddSavings = ddCurrentMonthOrders.reduce(
    (s, r) => s + r.discountCents,
    0
  );

  const ddThreeMoSpend = ddPastThreeMonths.reduce(
    (s, m) => s + m.spendCents,
    0
  );
  const ddThreeMoOrders = ddPastThreeMonths.reduce(
    (s, m) => s + m.tripCount,
    0
  );
  const ddWindowOrders = doordashReceipts.filter((r) =>
    windowMonthSet.has(r.purchaseMonth)
  );
  const ddScope =
    ddWindowOrders.length > 0 ? ddWindowOrders : doordashReceipts;

  // Separate Travel DoorDash telemetry (excluded from $500 monthly budget)
  const pastThreeMonthSet = new Set(pastThreeMonthMetas.map((m) => m.ym));
  const ddTravelCurrentOrders = travelDoordashReceipts.filter(
    (r) => r.purchaseMonth === currentMonthMeta.ym
  );
  const ddTravelPastThreeOrders = travelDoordashReceipts.filter((r) =>
    pastThreeMonthSet.has(r.purchaseMonth)
  );
  const ddTravelMonthlyTotals = [
    ...pastThreeMonthMetas,
    currentMonthMeta,
  ].map((m) => {
    const orders = travelDoordashReceipts.filter((r) => r.purchaseMonth === m.ym);
    return {
      month: m.ym,
      label: m.label,
      spendCents: orders.reduce((s, r) => s + r.totalCents, 0),
      orderCount: orders.length,
    };
  });

  const doordash: DoorDashAnalyticsSection = {
    monthlyBudgetCents: doordashBudgetCents,
    totalOrdersCount: allDoordashReceipts.length,
    budgetedOrdersCount: doordashReceipts.length,
    travelSummary: {
      currentMonthSpendCents: ddTravelCurrentOrders.reduce(
        (s, r) => s + r.totalCents,
        0
      ),
      currentMonthOrderCount: ddTravelCurrentOrders.length,
      threeMonthSpendCents: ddTravelPastThreeOrders.reduce(
        (s, r) => s + r.totalCents,
        0
      ),
      threeMonthOrderCount: ddTravelPastThreeOrders.length,
      totalSpendCents: travelDoordashReceipts.reduce(
        (s, r) => s + r.totalCents,
        0
      ),
      totalOrderCount: travelDoordashReceipts.length,
      monthlyTotals: ddTravelMonthlyTotals,
    },
    currentMonthSummary: {
      spendCents: ddCurrentSpend,
      remainingCents: ddRemaining,
      overageCents: ddOverage,
      utilizationPct: ddCurrentSnapshot.utilizationPct,
      paceExpectedCents: ddPaceExpected,
      paceDeltaCents: ddPaceDelta,
      projectedEndOfMonthCents: ddProjected,
      safeDailyAllowanceCents: ddSafeDaily,
      orderCount: ddCurrentSnapshot.tripCount,
      itemCount: ddCurrentSnapshot.itemCount,
      avgOrderCents: ddCurrentSnapshot.avgBasketCents,
      foodSubtotalCents: ddFoodSubtotal,
      deliveryFeesCents: ddDeliveryFees,
      serviceFeesCents: ddServiceFees,
      tipsCents: ddTips,
      totalOverheadCents: ddTotalOverhead,
      overheadPct: ddOverheadPct,
      savingsCapturedCents: ddSavings,
      status: computeBudgetStatus(
        ddCurrentSpend,
        doordashBudgetCents,
        ddCurrentSnapshot.utilizationPct,
        ddProjected
      ),
    },
    currentMonthDailyBurn: ddDailyBurn,
    pastThreeMonths: ddPastThreeMonths,
    fourMonthSeries: ddFourMonthSeries,
    threeMonthSummary: {
      totalBudgetCents: doordashBudgetCents * 3,
      totalSpendCents: ddThreeMoSpend,
      avgMonthlySpendCents: Math.round(ddThreeMoSpend / 3),
      netVarianceCents: ddThreeMoSpend - doordashBudgetCents * 3,
      monthsUnderBudget: ddPastThreeMonths.filter(
        (m) => m.spendCents <= m.budgetCents
      ).length,
      avgOrderCents:
        ddThreeMoOrders > 0 ? Math.round(ddThreeMoSpend / ddThreeMoOrders) : 0,
      totalOrders: ddThreeMoOrders,
    },
    merchantTelemetry: buildStoreTelemetry(ddScope, currentMonthMeta.ym),
    topOrderedItems: buildTopItems(doordashReceipts, false),
    weekdayPatterns: buildWeekdayPatterns(ddScope),
    recentOrders: allDoordashReceipts.slice(0, 40),
  };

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
    totalReceiptsCount: groceryReceipts.length,
    gmailSync: getGmailConnectionStatus(),
    doordashInbound: getDoorDashInboundStatus(),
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
        threeMonthTrips > 0
          ? Math.round(threeMonthTotalSpend / threeMonthTrips)
          : 0,
      totalTrips: threeMonthTrips,
    },
    categoryTrends,
    storeTelemetry: buildStoreTelemetry(groceryStoreScope, currentMonthMeta.ym),
    recurringItems: buildTopItems(groceryReceipts, true),
    weekdayPatterns: buildWeekdayPatterns(groceryStoreScope),
    recentReceipts: groceryReceipts.slice(0, 12),
    doordash,
  };
}
