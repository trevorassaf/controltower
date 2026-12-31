"use client";

import { useRef, useState } from "react";
import {
  CATEGORY_META,
  type GroceryAnalyticsOverview,
} from "@/lib/groceries/types";
import { BudgetLimitChart } from "./BudgetLimitChart";
import {
  formatDollars,
  formatSignedDollars,
  formatWholeDollars,
} from "./format";
import { ThreeMonthPerformanceChart } from "./ThreeMonthPerformanceChart";

interface DoorDashDashboardProps {
  overview: GroceryAnalyticsOverview;
  isPollingLive: boolean;
  autoPollEnabled: boolean;
  togglingTravelId: number | null;
  onToggleAutoPoll: () => void;
  onRefreshLiveNow: () => Promise<void>;
  onDismissConfirmation: () => Promise<void>;
  onImportComplete: (summary: string, nextOverview: GroceryAnalyticsOverview) => void;
  onUpdateBudget: (dollars: number) => Promise<void>;
  onToggleTravel: (id: number, nextIsTravel: boolean) => Promise<void>;
  onSelectMonthFilter: (monthYm: string) => void;
  onFilterMerchant: (merchantName: string) => void;
  onViewTravelLedger: () => void;
}

export function DoorDashDashboard({
  overview,
  isPollingLive,
  autoPollEnabled,
  togglingTravelId,
  onToggleAutoPoll,
  onRefreshLiveNow,
  onDismissConfirmation,
  onImportComplete,
  onUpdateBudget,
  onToggleTravel,
  onSelectMonthFilter,
  onFilterMerchant,
  onViewTravelLedger,
}: DoorDashDashboardProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [showSetupGuide, setShowSetupGuide] = useState<boolean>(false);
  const [showPasteBox, setShowPasteBox] = useState<boolean>(false);
  const [pastedEmail, setPastedEmail] = useState<string>("");
  const [isImporting, setIsImporting] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [orderListFilter, setOrderListFilter] = useState<
    "all" | "budgeted" | "travel"
  >("all");
  const dd = overview.doordash;
  const cur = dd.currentMonthSummary;
  const threeMo = dd.threeMonthSummary;
  const travel = dd.travelSummary;
  const inbound = overview.doordashInbound;

  const filteredRecentOrders = dd.recentOrders.filter((order) => {
    if (orderListFilter === "budgeted") return !order.isTravel;
    if (orderListFilter === "travel") return order.isTravel;
    return true;
  });

  const handleImportFiles = async (fileList: FileList) => {
    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (files.length === 0) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const formData = new FormData();
      for (const f of files) formData.append("files", f);
      const res = await fetch("/api/groceries/doordash/import", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setImportError(data.error || "Failed to import DoorDash files.");
        return;
      }
      if (data.overview) {
        onImportComplete(
          String(data.summary || "Import complete."),
          data.overview as GroceryAnalyticsOverview
        );
      }
    } catch {
      setImportError("Network error while importing DoorDash files.");
    } finally {
      setIsImporting(false);
    }
  };

  const handleImportPasted = async () => {
    if (!pastedEmail.trim()) return;
    setIsImporting(true);
    setImportError(null);
    try {
      const res = await fetch("/api/groceries/doordash/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailText: pastedEmail }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportError(data.error || "Failed to parse pasted DoorDash email.");
        return;
      }
      setPastedEmail("");
      setShowPasteBox(false);
      if (data.overview) {
        onImportComplete(
          String(data.summary || "Import complete."),
          data.overview as GroceryAnalyticsOverview
        );
      }
    } catch {
      setImportError("Network error while importing pasted email.");
    } finally {
      setIsImporting(false);
    }
  };

  const maxWeekdaySpend = Math.max(
    1,
    ...dd.weekdayPatterns.map((w) => w.totalSpendCents)
  );
  const overheadSegments = [
    {
      label: "Food Subtotal",
      cents: cur.foodSubtotalCents,
      color: "#3cc9e8",
    },
    {
      label: "Delivery Fees",
      cents: cur.deliveryFeesCents,
      color: "#68a8d8",
    },
    {
      label: "Service Fees",
      cents: cur.serviceFeesCents,
      color: "#f59d62",
    },
    {
      label: "Driver Tips",
      cents: cur.tipsCents,
      color: "#ddf4f9",
    },
  ];
  const overheadDenominator = Math.max(
    1,
    overheadSegments.reduce((s, seg) => s + seg.cents, 0)
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Gmail Auto-Forward Webhook + Backfill Command Bar */}
      <section className="fui-zone flex flex-col gap-3 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
              <span
                className={`h-2 w-2 ${
                  inbound.webhookConfigured ? "bg-[#3cc9e8]" : "bg-[#ed6748]"
                }`}
              />
              <span className="font-semibold tracking-[0.18em] text-[#ddf4f9]">
                GMAIL AUTO-FORWARD WEBHOOK // DOORDASH
              </span>
              <span
                className={`border px-2 py-0.5 text-[9px] tracking-[0.14em] ${
                  inbound.webhookConfigured
                    ? "border-[#3cc9e8]/55 bg-[#3cc9e8]/12 text-[#4bd0ec]"
                    : "border-[#ed6748]/55 bg-[#ed6748]/12 text-[#ff9379]"
                }`}
              >
                {inbound.webhookConfigured
                  ? "WEBHOOK READY · APP-SAFE"
                  : "WEBHOOK SECRET NOT SET"}
              </span>
            </div>
            <p className="font-mono text-[10px] text-[#6d848c]">
              {inbound.lastSummary
                ? `${inbound.lastSummary}${
                    inbound.lastReceivedAt
                      ? ` (${new Date(inbound.lastReceivedAt).toLocaleString()})`
                      : ""
                  }`
                : "Auto-forward DoorDash receipts from Gmail (compatible with Google Advanced Protection) — new orders register in real time."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleAutoPoll}
              className={`flex items-center gap-1.5 border px-2.5 py-1.5 font-mono text-[9px] tracking-[0.14em] transition-colors ${
                autoPollEnabled
                  ? "border-[#3cc9e8]/55 bg-[#3cc9e8]/12 text-[#4bd0ec]"
                  : "border-[#3cc9e8]/25 text-[#6d848c] hover:text-[#ddf4f9]"
              }`}
              title="Automatically refreshes DoorDash telemetry every 30s while viewing this page"
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  autoPollEnabled
                    ? "bg-[#3cc9e8] animate-fui-pulse"
                    : "bg-[#4a5f66]"
                }`}
              />
              <span>
                {isPollingLive
                  ? "REFRESHING..."
                  : autoPollEnabled
                    ? "LIVE 30S: ON"
                    : "LIVE 30S: OFF"}
              </span>
            </button>

            <button
              type="button"
              disabled={isPollingLive}
              onClick={() => void onRefreshLiveNow()}
              className="border border-[#3cc9e8]/35 px-2.5 py-1.5 font-mono text-[9px] tracking-[0.14em] text-[#8ba5ad] hover:border-[#3cc9e8] hover:text-[#ddf4f9] disabled:opacity-50"
            >
              CHECK NOW
            </button>

            <input
              ref={importInputRef}
              type="file"
              multiple
              accept=".mbox,.eml,.csv,text/plain,message/rfc822"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleImportFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />
            <button
              type="button"
              disabled={isImporting}
              onClick={() => importInputRef.current?.click()}
              className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/18 px-3.5 py-1.5 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#e4f6fa] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
            >
              {isImporting
                ? "IMPORTING..."
                : "IMPORT .MBOX / .EML / .CSV →"}
            </button>

            <button
              type="button"
              onClick={() => setShowPasteBox((v) => !v)}
              className="border border-[#3cc9e8]/35 px-2.5 py-1.5 font-mono text-[9px] tracking-[0.14em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a]"
            >
              PASTE EMAIL
            </button>

            <button
              type="button"
              onClick={() => setShowSetupGuide((v) => !v)}
              className="border border-[#3cc9e8]/35 px-2.5 py-1.5 font-mono text-[9px] tracking-[0.14em] text-[#8ba5ad] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
            >
              {showSetupGuide ? "HIDE SETUP" : "FORWARDING SETUP"}
            </button>
          </div>
        </div>

        {/* Captured Gmail Forwarding Confirmation Link (1-Click Verify!) */}
        {inbound.pendingConfirmation && (
          <div className="flex flex-col gap-2 border border-[#3cc9e8] bg-[#3cc9e8]/14 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="font-mono text-[10px] text-[#e4f6fa]">
              <div className="font-semibold tracking-[0.14em] text-[#4bd0ec]">
                GMAIL FORWARDING CONFIRMATION RECEIVED
              </div>
              <div className="mt-0.5 text-[#c8dce2]">
                {inbound.pendingConfirmation.confirmationCode
                  ? `Confirmation Code: ${inbound.pendingConfirmation.confirmationCode}`
                  : inbound.pendingConfirmation.subject}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {inbound.pendingConfirmation.confirmationUrl && (
                <a
                  href={inbound.pendingConfirmation.confirmationUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8] px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#05080a]"
                >
                  CONFIRM GMAIL FORWARDING ↗
                </a>
              )}
              <button
                type="button"
                onClick={() => void onDismissConfirmation()}
                className="border border-[#3cc9e8]/45 px-2.5 py-1 font-mono text-[9px] text-[#ddf4f9] hover:bg-[#3cc9e8]/20"
              >
                DISMISS
              </button>
            </div>
          </div>
        )}

        {importError && (
          <div className="border border-[#ed6748]/65 bg-[#ed6748]/12 px-3 py-2 font-mono text-[10px] text-[#ff9379]">
            {importError}
          </div>
        )}

        {showPasteBox && (
          <div className="flex flex-col gap-2 border-t border-[#3cc9e8]/14 pt-3">
            <textarea
              rows={6}
              value={pastedEmail}
              onChange={(e) => setPastedEmail(e.target.value)}
              placeholder="Paste a DoorDash order confirmation email body here..."
              className="w-full border border-[#3cc9e8]/30 bg-[#06090c] p-2.5 font-mono text-xs text-[#ddf4f9] placeholder:text-[#4c6168] focus:border-[#3cc9e8] focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="border border-[#3cc9e8]/25 px-3 py-1 font-mono text-[9px] text-[#6d848c]"
              >
                CANCEL
              </button>
              <button
                type="button"
                disabled={isImporting || !pastedEmail.trim()}
                onClick={() => void handleImportPasted()}
                className="border border-[#3cc9e8] bg-[#3cc9e8]/18 px-3.5 py-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-[#e4f6fa] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
              >
                {isImporting ? "PARSING..." : "IMPORT ORDER →"}
              </button>
            </div>
          </div>
        )}

        {showSetupGuide && (
          <div className="space-y-2 border-t border-[#3cc9e8]/14 pt-3 font-mono text-[10px] text-[#8ba5ad]">
            <div className="text-[#ddf4f9]">
              SELF-HOSTED GMAIL AUTO-FORWARD (ADVANCED PROTECTION SAFE):
            </div>
            <div>
              1. Inbound Address:{" "}
              <span className="text-[#4bd0ec]">doordash@allicinlabs.com</span>{" "}
              (received directly by your self-hosted STARTTLS SMTP bridge on port 25).
            </div>
            <div>
              2. In GoDaddy DNS for <span className="text-[#ddf4f9]">allicinlabs.com</span>, add an{" "}
              <span className="text-[#ddf4f9]">MX</span> record: Name{" "}
              <span className="text-[#ddf4f9]">@</span>, Value{" "}
              <span className="text-[#4bd0ec]">allicinlabs.com</span>, Priority{" "}
              <span className="text-[#ddf4f9]">10</span>.
            </div>
            <div>
              3. In Gmail → Settings → Forwarding → add{" "}
              <span className="text-[#4bd0ec]">doordash@allicinlabs.com</span>. The Google confirmation link will appear right above this box in ~30s so you can verify in 1 click, then add a Gmail filter for{" "}
              <span className="text-[#ddf4f9]">from:doordash.com</span> → Forward to{" "}
              <span className="text-[#4bd0ec]">doordash@allicinlabs.com</span>.
            </div>
            <div>
              4. To backfill the past 3 months: label{" "}
              <span className="text-[#ddf4f9]">from:doordash.com</span> as{" "}
              <span className="text-[#ddf4f9]">DoorDash</span>, export only that label in Google Takeout (`.mbox`), and upload it via{" "}
              <span className="text-[#4bd0ec]">IMPORT .MBOX / .EML / .CSV</span> above.
            </div>
          </div>
        )}
      </section>

      {/* 6-Card DoorDash KPI Telemetry Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            DOORDASH MTD SPEND
          </div>
          <div
            className={`mt-1 font-sans text-2xl font-light ${
              cur.status === "over_limit" ? "chroma-red" : "chroma-teal"
            }`}
          >
            {formatDollars(cur.spendCents)}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            {cur.utilizationPct}% OF {formatWholeDollars(dd.monthlyBudgetCents)}
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div
            className={`font-mono text-[9px] tracking-[0.18em] ${
              cur.overageCents > 0 ? "text-[#ed6748]" : "text-[#3cc9e8]"
            }`}
          >
            {cur.overageCents > 0 ? "OVER BUDGET" : "REMAINING BUDGET"}
          </div>
          <div
            className={`mt-1 font-sans text-2xl font-light ${
              cur.overageCents > 0 ? "chroma-red" : "chroma-teal"
            }`}
          >
            {cur.overageCents > 0
              ? `+${formatDollars(cur.overageCents)}`
              : formatDollars(cur.remainingCents)}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            {overview.daysRemaining} DAYS LEFT ·{" "}
            {formatWholeDollars(cur.safeDailyAllowanceCents)}/DAY
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            PROJECTED MONTH-END
          </div>
          <div
            className={`mt-1 font-sans text-2xl font-light ${
              cur.projectedEndOfMonthCents > dd.monthlyBudgetCents
                ? "chroma-red"
                : "chroma-white"
            }`}
          >
            {formatWholeDollars(cur.projectedEndOfMonthCents)}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            PACE {formatSignedDollars(cur.paceDeltaCents)}
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            3-MO AVG / MONTH
          </div>
          <div className="chroma-white mt-1 font-sans text-2xl font-light">
            {formatWholeDollars(threeMo.avgMonthlySpendCents)}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            {threeMo.monthsUnderBudget}/3 MONTHS UNDER LIMIT
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            FEES + TIPS (MTD)
          </div>
          <div className="chroma-teal mt-1 font-sans text-2xl font-light">
            {formatDollars(cur.totalOverheadCents)}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            {cur.overheadPct}% DELIVERY OVERHEAD
          </div>
        </div>

        <div className="fui-zone p-3.5">
          <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
            AVG ORDER (MTD)
          </div>
          <div className="chroma-white mt-1 font-sans text-2xl font-light">
            {formatDollars(cur.avgOrderCents)}
          </div>
          <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
            {cur.orderCount} ORDERS · {cur.itemCount} ITEMS
          </div>
        </div>
      </div>

      {/* Travel Purchases Separate Tracker Strip (Excluded from $500 Budget) */}
      <section className="fui-zone flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 bg-[#ddf4f9]" />
            <span className="font-semibold tracking-[0.18em] text-[#ddf4f9]">
              TRAVEL PURCHASES // EXCLUDED FROM{" "}
              {formatWholeDollars(dd.monthlyBudgetCents)} BUDGET
            </span>
          </div>
          <span className="hidden text-[#3cc9e8]/30 sm:inline">|</span>
          <span className="text-[#8ba5ad]">
            THIS MONTH:{" "}
            <span className="text-[#e4f6fa]">
              {formatDollars(travel.currentMonthSpendCents)}
            </span>{" "}
            ({travel.currentMonthOrderCount}{" "}
            {travel.currentMonthOrderCount === 1 ? "ORDER" : "ORDERS"})
          </span>
          <span className="text-[#3cc9e8]/30">|</span>
          <span className="text-[#8ba5ad]">
            PAST 3 MO:{" "}
            <span className="text-[#e4f6fa]">
              {formatDollars(travel.threeMonthSpendCents)}
            </span>{" "}
            ({travel.threeMonthOrderCount})
          </span>
          <span className="text-[#3cc9e8]/30">|</span>
          <span className="text-[#8ba5ad]">
            ALL-TIME TRAVEL:{" "}
            <span className="text-[#4bd0ec]">
              {formatDollars(travel.totalSpendCents)}
            </span>{" "}
            ({travel.totalOrderCount})
          </span>
        </div>

        <button
          type="button"
          onClick={onViewTravelLedger}
          className="border border-[#3cc9e8]/40 px-3 py-1 font-mono text-[9px] tracking-[0.14em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a]"
        >
          VIEW TRAVEL IN LEDGER →
        </button>
      </section>

      {/* Primary DoorDash Budget Graphs ($500 limit + Past 3 Months) */}
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
        <BudgetLimitChart
          overview={overview}
          channel="doordash"
          onUpdateBudget={onUpdateBudget}
        />

        <ThreeMonthPerformanceChart
          overview={overview}
          channel="doordash"
          onSelectMonthFilter={onSelectMonthFilter}
        />
      </div>

      {/* DoorDash Deep Telemetry Grid */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* 1. Delivery Overhead Breakdown */}
        <section className="fui-zone p-4">
          <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
            <div>
              <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
                OVERHEAD // FOOD VS FEES & TIPS (MTD)
              </div>
              <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
                DELIVERY COST BREAKDOWN
              </h3>
            </div>
            <span className="font-mono text-[9px] text-[#4bd0ec]">
              {cur.overheadPct}% OVERHEAD
            </span>
          </div>

          {cur.spendCents === 0 ? (
            <div className="py-10 text-center font-mono text-xs text-[#5e747c]">
              SYNC DOORDASH ORDERS FROM GMAIL TO ANALYZE FEES & TIPS.
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Stacked Cost Bar */}
              <div className="flex h-4 w-full overflow-hidden bg-[#141d24]">
                {overheadSegments.map((seg) => {
                  const pct = (seg.cents / overheadDenominator) * 100;
                  if (pct <= 0) return null;
                  return (
                    <div
                      key={seg.label}
                      style={{
                        width: `${pct}%`,
                        backgroundColor: seg.color,
                      }}
                      title={`${seg.label}: ${formatDollars(seg.cents)}`}
                    />
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5 font-mono text-[10px]">
                {overheadSegments.map((seg) => (
                  <div
                    key={seg.label}
                    className="flex items-center justify-between border border-[#3cc9e8]/14 bg-[#070b0f]/85 px-3 py-2"
                  >
                    <span className="flex items-center gap-2 text-[#8ba5ad]">
                      <span
                        className="h-2 w-2"
                        style={{ backgroundColor: seg.color }}
                      />
                      {seg.label}
                    </span>
                    <span className="text-[#e4f6fa]">
                      {formatDollars(seg.cents)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between border-t border-[#3cc9e8]/14 pt-2.5 font-mono text-[10px]">
                <span className="text-[#627a82]">
                  DASHPASS / PROMO SAVINGS (MTD)
                </span>
                <span className="text-[#4bd0ec]">
                  {formatDollars(cur.savingsCapturedCents)}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* 2. Top DoorDash Merchants */}
        <section className="fui-zone p-4">
          <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
            <div>
              <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
                MERCHANT // DOORDASH SPEND BY RESTAURANT
              </div>
              <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
                TOP DOORDASH MERCHANTS (4-MO WINDOW)
              </h3>
            </div>
            <span className="font-mono text-[9px] text-[#4bd0ec]">
              {dd.merchantTelemetry.length} MERCHANTS
            </span>
          </div>

          {dd.merchantTelemetry.length === 0 ? (
            <div className="py-10 text-center font-mono text-xs text-[#5e747c]">
              NO DOORDASH ORDERS RECORDED YET.
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              {dd.merchantTelemetry.slice(0, 6).map((m) => (
                <div
                  key={m.normalizedStore}
                  className="border border-[#3cc9e8]/14 bg-[#070b0f]/85 p-2.5 transition-colors hover:border-[#3cc9e8]/45"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onFilterMerchant(m.storeName)}
                        className="font-sans text-sm font-medium text-[#e4f6fa] hover:text-[#4bd0ec]"
                      >
                        {m.storeName}
                      </button>
                      <span className="border border-[#3cc9e8]/25 px-1.5 py-0.5 font-mono text-[8px] text-[#7ea0aa]">
                        {m.tripCount} ORDERS
                      </span>
                    </div>
                    <div className="font-mono text-xs text-[#ddf4f9]">
                      {formatDollars(m.totalSpendCents)}{" "}
                      <span className="text-[10px] text-[#5e747c]">
                        ({m.sharePct}%)
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 bg-[#152028]">
                    <div
                      className="h-full bg-[#3cc9e8]"
                      style={{ width: `${Math.min(100, m.sharePct)}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] text-[#6d848c]">
                    <span>
                      AVG ORDER:{" "}
                      <span className="text-[#c8dce2]">
                        {formatDollars(m.avgBasketCents)}
                      </span>
                    </span>
                    <span>
                      THIS MONTH:{" "}
                      <span className="text-[#4bd0ec]">
                        {formatDollars(m.currentMonthSpendCents)}
                      </span>
                    </span>
                    <span>LAST: {m.lastVisitDate}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 3. Top 10 Ordered DoorDash Items */}
        <section className="fui-zone p-4">
          <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
            <div>
              <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
                RANKING // TOP 10 BY DOLLAR SPEND
              </div>
              <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
                TOP DOORDASH ITEMS
              </h3>
            </div>
            <span className="font-mono text-[9px] text-[#4bd0ec]">
              TOP 10 BY $
            </span>
          </div>

          {dd.topOrderedItems.length === 0 ? (
            <div className="py-10 text-center font-mono text-xs text-[#5e747c]">
              TOP ORDERED ITEMS APPEAR AFTER SYNCING DOORDASH RECEIPTS.
            </div>
          ) : (
            <div className="mt-3 overflow-x-auto">
              {(() => {
                const topItems = dd.topOrderedItems.slice(0, 10);
                const maxSpend = Math.max(
                  1,
                  ...topItems.map((i) => i.totalSpendCents)
                );
                return (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#3cc9e8]/20 font-mono text-[8px] tracking-[0.16em] text-[#627a82]">
                        <th className="w-7 py-1.5 pr-2">#</th>
                        <th className="py-1.5 pr-2">ITEM</th>
                        <th className="px-2 py-1.5">ORDERS</th>
                        <th className="hidden w-24 px-2 py-1.5 sm:table-cell">
                          RELATIVE
                        </th>
                        <th className="py-1.5 pl-2 text-right">TOTAL SPEND</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#3cc9e8]/10 font-mono text-[10px]">
                      {topItems.map((it, idx) => (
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
                          </td>
                          <td className="px-2 py-2 text-[#4bd0ec]">
                            {it.purchaseCount}×
                          </td>
                          <td className="hidden px-2 py-2 sm:table-cell">
                            <div className="h-1.5 w-full bg-[#152028]">
                              <div
                                className="h-full bg-[#3cc9e8]"
                                style={{
                                  width: `${Math.min(
                                    100,
                                    (it.totalSpendCents / maxSpend) * 100
                                  )}%`,
                                }}
                              />
                            </div>
                          </td>
                          <td className="py-2 pl-2 text-right font-semibold text-[#ddf4f9]">
                            {formatDollars(it.totalSpendCents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          )}
        </section>

        {/* 4. DoorDash Weekday Cadence */}
        <section className="fui-zone flex flex-col justify-between p-4">
          <div className="flex items-center justify-between border-b border-[#3cc9e8]/16 pb-2.5">
            <div>
              <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
                CADENCE // DOORDASH ORDERING SPECTRUM
              </div>
              <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
                ORDERS & SPEND BY DAY OF WEEK
              </h3>
            </div>
            <span className="font-mono text-[9px] text-[#4bd0ec]">
              7-CH SIGNAL
            </span>
          </div>

          <div className="mt-4 grid grid-cols-7 gap-2">
            {dd.weekdayPatterns.map((day) => {
              const level =
                day.totalSpendCents === 0
                  ? 0
                  : Math.max(
                      1,
                      Math.min(
                        8,
                        Math.round(
                          (day.totalSpendCents / maxWeekdaySpend) * 8
                        )
                      )
                    );
              const isWeekend =
                day.weekdayIndex === 0 || day.weekdayIndex === 6;
              return (
                <div
                  key={day.label}
                  className="flex flex-col items-center gap-1"
                  title={`${day.label}: ${day.tripCount} orders · ${formatDollars(
                    day.totalSpendCents
                  )} total`}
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

          <div className="mt-4 flex items-center justify-between border-t border-[#3cc9e8]/14 pt-3 font-mono text-[10px] text-[#6d848c]">
            <span>BUDGETED / TOTAL DOORDASH ORDERS</span>
            <span className="text-[#ddf4f9]">
              {dd.budgetedOrdersCount} / {dd.totalOrdersCount}
            </span>
          </div>
        </section>
      </div>

      {/* Recent DoorDash Orders — 1-Click Travel Purchase Tagging */}
      <section className="fui-zone p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#3cc9e8]/16 pb-2.5">
          <div>
            <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
              CLASSIFICATION // BUDGETED VS TRAVEL PURCHASES
            </div>
            <h3 className="mt-0.5 font-sans text-base font-medium tracking-[0.06em] text-[#e4f6fa]">
              DOORDASH ORDERS — MARK TRAVEL PURCHASES
            </h3>
          </div>

          <div className="flex items-center gap-1.5 font-mono text-[9px]">
            {(
              [
                { id: "all", label: `ALL (${dd.recentOrders.length})` },
                {
                  id: "budgeted",
                  label: `BUDGETED (${dd.recentOrders.filter((o) => !o.isTravel).length})`,
                },
                {
                  id: "travel",
                  label: `TRAVEL (${dd.recentOrders.filter((o) => o.isTravel).length})`,
                },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setOrderListFilter(f.id)}
                className={`border px-2 py-1 tracking-[0.12em] transition-colors ${
                  orderListFilter === f.id
                    ? "border-[#3cc9e8] bg-[#3cc9e8]/15 text-[#ddf4f9]"
                    : "border-[#3cc9e8]/20 text-[#6d848c] hover:text-[#c8dce2]"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {filteredRecentOrders.length === 0 ? (
          <div className="py-8 text-center font-mono text-xs text-[#5e747c]">
            {dd.recentOrders.length === 0
              ? "NO DOORDASH ORDERS SYNCED YET. CONNECT GMAIL ABOVE TO IMPORT ORDERS."
              : "NO ORDERS MATCH THIS FILTER."}
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#3cc9e8]/20 font-mono text-[8px] tracking-[0.16em] text-[#627a82]">
                  <th className="py-1.5 pr-3">DATE</th>
                  <th className="px-2 py-1.5">MERCHANT</th>
                  <th className="px-2 py-1.5">FEES + TIP</th>
                  <th className="px-2 py-1.5 text-right">TOTAL</th>
                  <th className="py-1.5 pl-3 text-right">BUDGET STATUS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#3cc9e8]/10 font-mono text-[10px]">
                {filteredRecentOrders.map((order) => {
                  const overhead =
                    order.deliveryFeeCents +
                    order.serviceFeeCents +
                    order.tipCents;
                  const busy = togglingTravelId === order.id;
                  return (
                    <tr
                      key={order.id}
                      className={`transition-colors ${
                        order.isTravel
                          ? "bg-[#ddf4f9]/[0.03] hover:bg-[#ddf4f9]/[0.06]"
                          : "hover:bg-[#3cc9e8]/[0.04]"
                      }`}
                    >
                      <td className="py-2 pr-3 text-[#8ba5ad]">
                        {order.purchaseDate}
                      </td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2">
                          <span className="font-sans text-xs font-medium text-[#e4f6fa]">
                            {order.storeName}
                          </span>
                          {order.isTravel && (
                            <span className="border border-[#ddf4f9]/55 bg-[#ddf4f9]/12 px-1.5 py-0.5 text-[8px] text-[#ddf4f9]">
                              TRAVEL
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2 py-2 text-[#6d848c]">
                        {overhead > 0 ? formatDollars(overhead) : "—"}
                      </td>
                      <td className="px-2 py-2 text-right font-semibold text-[#ddf4f9]">
                        {formatDollars(order.totalCents)}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onToggleTravel(order.id, !order.isTravel)
                          }
                          className={`border px-2.5 py-1 text-[9px] tracking-[0.12em] transition-colors disabled:opacity-50 ${
                            order.isTravel
                              ? "border-[#ddf4f9]/65 bg-[#ddf4f9]/14 text-[#ddf4f9] hover:border-[#3cc9e8] hover:text-[#4bd0ec]"
                              : "border-[#3cc9e8]/30 text-[#789198] hover:border-[#ddf4f9]/65 hover:text-[#ddf4f9]"
                          }`}
                          title={
                            order.isTravel
                              ? "Click to include back in your monthly DoorDash budget"
                              : "Click to mark as a travel purchase and exclude from monthly budget"
                          }
                        >
                          {busy
                            ? "SAVING..."
                            : order.isTravel
                              ? "TRAVEL · EXCLUDED ✕"
                              : "MARK AS TRAVEL"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
