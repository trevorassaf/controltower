export type GroceryCategory =
  | "produce"
  | "meat_seafood"
  | "dairy_eggs"
  | "bakery_grains"
  | "pantry"
  | "frozen"
  | "beverages"
  | "snacks"
  | "prepared_deli"
  | "household"
  | "other";

export const GROCERY_CATEGORIES: GroceryCategory[] = [
  "produce",
  "meat_seafood",
  "dairy_eggs",
  "bakery_grains",
  "pantry",
  "frozen",
  "beverages",
  "snacks",
  "prepared_deli",
  "household",
  "other",
];

export const CATEGORY_META: Record<
  GroceryCategory,
  { label: string; shortLabel: string; color: string }
> = {
  produce: { label: "Produce", shortLabel: "PROD", color: "#2bb8d6" },
  meat_seafood: { label: "Meat & Seafood", shortLabel: "MEAT", color: "#ed6748" },
  dairy_eggs: { label: "Dairy & Eggs", shortLabel: "DAIRY", color: "#4bd0ec" },
  bakery_grains: { label: "Bakery & Grains", shortLabel: "BAKERY", color: "#ddf4f9" },
  pantry: { label: "Pantry & Dry Goods", shortLabel: "PANTRY", color: "#68a8d8" },
  frozen: { label: "Frozen", shortLabel: "FROZN", color: "#80d8ff" },
  beverages: { label: "Beverages", shortLabel: "BEV", color: "#46d8c5" },
  snacks: { label: "Snacks & Treats", shortLabel: "SNACK", color: "#f59d62" },
  prepared_deli: { label: "Prepared & Deli", shortLabel: "DELI", color: "#f07b6e" },
  household: { label: "Household & Care", shortLabel: "HOUSE", color: "#8aa3ad" },
  other: { label: "Other", shortLabel: "OTHER", color: "#5e747c" },
};

export interface ReceiptItemInput {
  rawName: string;
  name: string;
  category: GroceryCategory;
  quantity: number;
  unit: string;
  unitPriceCents: number;
  totalPriceCents: number;
  discountCents?: number;
  isOrganic?: boolean;
}

export interface ReceiptItem extends ReceiptItemInput {
  id: number;
  receiptId: number;
  normalizedName: string;
  discountCents: number;
  isOrganic: boolean;
}

export type PurchaseChannel = "grocery" | "doordash";

export interface GroceryReceipt {
  id: number;
  channel: PurchaseChannel;
  storeName: string;
  normalizedStore: string;
  storeLocation: string;
  purchaseDate: string; // YYYY-MM-DD
  purchaseMonth: string; // YYYY-MM
  currency: string;
  paymentMethod: string;
  subtotalCents: number;
  taxCents: number;
  deliveryFeeCents: number;
  serviceFeeCents: number;
  tipCents: number;
  discountCents: number;
  totalCents: number;
  itemCount: number;
  notes: string;
  imageFilename: string | null;
  imageMime: string | null;
  externalId: string | null;
  extractionSource: "gemini" | "manual" | "demo" | "gmail";
  extractionConfidence: number | null;
  isTravel: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  items: ReceiptItem[];
}

export interface ExtractedReceiptDraft {
  storeName: string;
  storeLocation: string;
  purchaseDate: string;
  dateSource?: "ocr" | "exif" | "today_fallback";
  exifDateTag?: string | null;
  receiptRegionLabel?: string | null;
  sourceFileName?: string | null;
  currency: string;
  paymentMethod: string;
  subtotalCents: number;
  taxCents: number;
  discountCents: number;
  totalCents: number;
  notes: string;
  extractionSource: "gemini" | "manual";
  extractionConfidence: number;
  warnings: string[];
  imageFilename: string | null;
  imageMime: string | null;
  items: ReceiptItemInput[];
}

export interface DailyBurnPoint {
  day: number;
  date: string;
  dailySpendCents: number;
  cumulativeSpendCents: number;
  idealPaceCents: number;
  tripCount: number;
  stores: string[];
}

export interface MonthlyBudgetSnapshot {
  month: string; // YYYY-MM
  label: string; // e.g. "DEC 2026"
  shortLabel: string; // e.g. "DEC"
  isCurrentMonth: boolean;
  budgetCents: number;
  spendCents: number;
  varianceCents: number; // spend - budget (negative = under budget)
  remainingCents: number; // max(budget - spend, 0)
  overageCents: number; // max(spend - budget, 0)
  utilizationPct: number;
  tripCount: number;
  itemCount: number;
  avgBasketCents: number;
  categoryTotals: Partial<Record<GroceryCategory, number>>;
}

export interface CategoryTrendRow {
  category: GroceryCategory;
  label: string;
  color: string;
  currentMonthCents: number;
  currentMonthSharePct: number;
  threeMonthAvgCents: number;
  threeMonthTotalCents: number;
  deltaVsThreeMonthAvgPct: number | null;
  itemCount: number;
}

export interface StoreTelemetryRow {
  storeName: string;
  normalizedStore: string;
  tripCount: number;
  totalSpendCents: number;
  avgBasketCents: number;
  sharePct: number;
  lastVisitDate: string;
  currentMonthSpendCents: number;
}

export interface ItemTrendRow {
  name: string;
  normalizedName: string;
  category: GroceryCategory;
  purchaseCount: number;
  totalQuantity: number;
  totalSpendCents: number;
  avgUnitPriceCents: number;
  latestUnitPriceCents: number;
  firstUnitPriceCents: number;
  priceChangePct: number | null;
  lastPurchasedDate: string;
  variants: string[];
}

export interface WeekdayPatternRow {
  weekdayIndex: number; // 0 = Sun .. 6 = Sat
  label: string;
  tripCount: number;
  totalSpendCents: number;
  avgBasketCents: number;
}

export interface GmailSyncStatus {
  connected: boolean;
  email: string | null;
  lastSyncedAt: string | null;
  lastSyncSummary: string | null;
}

export interface DoorDashInboundStatus {
  webhookConfigured: boolean;
  lastReceivedAt: string | null;
  lastSummary: string | null;
  pendingConfirmation: {
    receivedAt: string;
    subject: string;
    confirmationCode: string | null;
    confirmationUrl: string | null;
    snippet: string;
  } | null;
}

export interface DoorDashTravelSummary {
  currentMonthSpendCents: number;
  currentMonthOrderCount: number;
  threeMonthSpendCents: number;
  threeMonthOrderCount: number;
  totalSpendCents: number;
  totalOrderCount: number;
  monthlyTotals: Array<{
    month: string;
    label: string;
    spendCents: number;
    orderCount: number;
  }>;
}

export interface DoorDashAnalyticsSection {
  monthlyBudgetCents: number;
  totalOrdersCount: number;
  budgetedOrdersCount: number;
  travelSummary: DoorDashTravelSummary;
  currentMonthSummary: {
    spendCents: number;
    remainingCents: number;
    overageCents: number;
    utilizationPct: number;
    paceExpectedCents: number;
    paceDeltaCents: number;
    projectedEndOfMonthCents: number;
    safeDailyAllowanceCents: number;
    orderCount: number;
    itemCount: number;
    avgOrderCents: number;
    foodSubtotalCents: number;
    deliveryFeesCents: number;
    serviceFeesCents: number;
    tipsCents: number;
    totalOverheadCents: number;
    overheadPct: number;
    savingsCapturedCents: number;
    status: "on_track" | "caution" | "over_limit";
  };
  currentMonthDailyBurn: DailyBurnPoint[];
  pastThreeMonths: MonthlyBudgetSnapshot[];
  fourMonthSeries: MonthlyBudgetSnapshot[];
  threeMonthSummary: {
    totalBudgetCents: number;
    totalSpendCents: number;
    avgMonthlySpendCents: number;
    netVarianceCents: number;
    monthsUnderBudget: number;
    avgOrderCents: number;
    totalOrders: number;
  };
  merchantTelemetry: StoreTelemetryRow[];
  topOrderedItems: ItemTrendRow[];
  weekdayPatterns: WeekdayPatternRow[];
  recentOrders: GroceryReceipt[];
}

export interface GroceryAnalyticsOverview {
  timezone: string;
  todayDate: string; // YYYY-MM-DD
  currentMonth: string; // YYYY-MM
  dayOfMonth: number;
  daysInMonth: number;
  daysRemaining: number;
  monthlyBudgetCents: number;
  geminiConfigured: boolean;
  geminiModel: string;
  hasDemoData: boolean;
  totalReceiptsCount: number;
  gmailSync: GmailSyncStatus;
  doordashInbound: DoorDashInboundStatus;
  currentMonthSummary: {
    spendCents: number;
    remainingCents: number;
    overageCents: number;
    utilizationPct: number;
    paceExpectedCents: number;
    paceDeltaCents: number; // spend - paceExpected (positive = ahead of pace)
    projectedEndOfMonthCents: number;
    safeDailyAllowanceCents: number;
    tripCount: number;
    itemCount: number;
    avgBasketCents: number;
    savingsCapturedCents: number;
    organicSpendPct: number;
    status: "on_track" | "caution" | "over_limit";
  };
  currentMonthDailyBurn: DailyBurnPoint[];
  /** Past 3 completed months in chronological order */
  pastThreeMonths: MonthlyBudgetSnapshot[];
  /** Past 3 completed months + current month for continuous trend context */
  fourMonthSeries: MonthlyBudgetSnapshot[];
  threeMonthSummary: {
    totalBudgetCents: number;
    totalSpendCents: number;
    avgMonthlySpendCents: number;
    netVarianceCents: number;
    monthsUnderBudget: number;
    avgBasketCents: number;
    totalTrips: number;
  };
  categoryTrends: CategoryTrendRow[];
  storeTelemetry: StoreTelemetryRow[];
  recurringItems: ItemTrendRow[];
  weekdayPatterns: WeekdayPatternRow[];
  recentReceipts: GroceryReceipt[];
  doordash: DoorDashAnalyticsSection;
}
