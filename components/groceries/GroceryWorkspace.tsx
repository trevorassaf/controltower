"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionUser } from "@/lib/auth";
import type {
  GroceryAnalyticsOverview,
  GroceryCategory,
  GroceryReceipt,
  PurchaseChannel,
} from "@/lib/groceries/types";
import { BudgetLimitChart } from "./BudgetLimitChart";
import { DoorDashDashboard } from "./DoorDashDashboard";
import { formatDollars, formatSignedDollars, formatWholeDollars } from "./format";
import { ReceiptLedger } from "./ReceiptLedger";
import { ReceiptUploadConsole } from "./ReceiptUploadConsole";
import { SpendingTrendsPanel } from "./SpendingTrendsPanel";
import { ThreeMonthPerformanceChart } from "./ThreeMonthPerformanceChart";

type GroceryTabId = "dashboard" | "doordash" | "upload" | "ledger" | "trends";

interface GroceryWorkspaceProps {
  user: SessionUser;
  initialOverview: GroceryAnalyticsOverview;
  gmailConnectedJustNow?: boolean;
}

const GROCERY_TABS: Array<{ id: GroceryTabId; label: string; accent?: "red" }> = [
  { id: "dashboard", label: "GROCERIES" },
  { id: "doordash", label: "DOORDASH" },
  { id: "upload", label: "UPLOAD RECEIPTS", accent: "red" },
  { id: "ledger", label: "RECEIPT LEDGER" },
  { id: "trends", label: "BUYING TRENDS" },
];

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function GroceryWorkspace({
  user,
  initialOverview,
  gmailConnectedJustNow = false,
}: GroceryWorkspaceProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<GroceryTabId>(
    gmailConnectedJustNow ? "doordash" : "dashboard"
  );
  const [overview, setOverview] =
    useState<GroceryAnalyticsOverview>(initialOverview);
  const [receipts, setReceipts] = useState<GroceryReceipt[]>([]);
  const [isLoadingReceipts, setIsLoadingReceipts] = useState<boolean>(false);
  const [channelFilter, setChannelFilter] = useState<PurchaseChannel | "all">(
    "all"
  );
  const [travelFilter, setTravelFilter] = useState<
    "all" | "budgeted" | "travel"
  >("all");
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [storeFilter, setStoreFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<GroceryCategory | "all">(
    "all"
  );
  const [editingReceipt, setEditingReceipt] = useState<GroceryReceipt | null>(
    null
  );
  const [isDemoBusy, setIsDemoBusy] = useState<boolean>(false);
  const [isSyncingGmail, setIsSyncingGmail] = useState<boolean>(false);
  const [autoPollEnabled, setAutoPollEnabled] = useState<boolean>(true);
  const [isPollingGmail, setIsPollingGmail] = useState<boolean>(false);
  const [togglingTravelId, setTogglingTravelId] = useState<number | null>(null);
  const lastPollAtRef = useRef<number>(0);
  const isPollingRef = useRef<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(
    gmailConnectedJustNow
      ? "Gmail connected (read-only). Auto-sync is live (30s active check + 2h background sync) — running initial DoorDash import..."
      : null
  );
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>("--:--:-- PT");

  useEffect(() => {
    const updateClock = () => {
      const formatted = new Intl.DateTimeFormat("en-US", {
        timeZone: overview.timezone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(new Date());
      setClockText(`${formatted} PT`);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, [overview.timezone]);

  const runSilentDoorDashPoll = useCallback(async () => {
    if (isPollingRef.current) return;
    if (
      typeof document !== "undefined" &&
      document.visibilityState !== "visible"
    ) {
      return;
    }
    isPollingRef.current = true;
    lastPollAtRef.current = Date.now();
    setIsPollingGmail(true);
    try {
      const res = await fetch("/api/groceries/doordash/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "poll", daysBack: 7, maxMessages: 20 }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 || data.authError) {
          setAutoPollEnabled(false);
          setBannerError(
            data.error ||
              "Gmail auto-sync paused — please reconnect Gmail in the DoorDash tab."
          );
        }
        return;
      }
      if (data.changed && data.overview) {
        setOverview(data.overview as GroceryAnalyticsOverview);
        setReceipts([]);
        const count = Number(data.result?.importedCount ?? 0);
        if (count > 0) {
          setStatusNotice(
            `LIVE GMAIL SYNC: Imported ${count} new DoorDash ${
              count === 1 ? "order" : "orders"
            } automatically.`
          );
        }
      } else if (data.gmailSync) {
        setOverview((prev) => ({
          ...prev,
          gmailSync: data.gmailSync,
        }));
      }
    } catch {
      // Transient network hiccup; retry on next 30s tick
    } finally {
      isPollingRef.current = false;
      setIsPollingGmail(false);
    }
  }, []);

  // Automatically poll Gmail for new DoorDash receipts every 30s while actively viewing /groceries
  useEffect(() => {
    if (!overview.gmailSync.connected || !autoPollEnabled) return;

    const POLL_INTERVAL_MS = 30_000;
    const interval = setInterval(() => {
      void runSilentDoorDashPoll();
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastPollAtRef.current >= POLL_INTERVAL_MS
      ) {
        void runSilentDoorDashPoll();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [autoPollEnabled, overview.gmailSync.connected, runSilentDoorDashPoll]);

  const refreshReceipts = useCallback(async () => {
    setIsLoadingReceipts(true);
    try {
      const res = await fetch("/api/groceries/receipts?limit=300", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as { receipts: GroceryReceipt[] };
        setReceipts(data.receipts);
      }
    } finally {
      setIsLoadingReceipts(false);
    }
  }, []);

  const handleSelectTab = useCallback(
    (tabId: GroceryTabId) => {
      setActiveTab(tabId);
      if (tabId === "ledger" && receipts.length === 0) {
        void refreshReceipts();
      }
    },
    [receipts.length, refreshReceipts]
  );

  const handleUpdateBudget = useCallback(async (dollars: number) => {
    setBannerError(null);
    const res = await fetch("/api/groceries/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ monthlyBudgetDollars: dollars }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBannerError(data.error || "Failed to update monthly budget.");
      return;
    }
    setOverview(data.overview as GroceryAnalyticsOverview);
    setStatusNotice(
      `Monthly grocery budget ceiling updated to ${formatWholeDollars(
        data.monthlyBudgetCents as number
      )}.`
    );
  }, []);

  const handleUpdateDoorDashBudget = useCallback(async (dollars: number) => {
    setBannerError(null);
    const res = await fetch("/api/groceries/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doordashBudgetDollars: dollars }),
    });
    const data = await res.json();
    if (!res.ok) {
      setBannerError(data.error || "Failed to update DoorDash budget.");
      return;
    }
    setOverview(data.overview as GroceryAnalyticsOverview);
    setStatusNotice(
      `Monthly DoorDash budget ceiling updated to ${formatWholeDollars(
        data.doordashBudgetCents as number
      )}.`
    );
  }, []);

  const handleSyncDoorDashGmail = useCallback(
    async (daysBack: number) => {
      if (isSyncingGmail) return;
      setIsSyncingGmail(true);
      setBannerError(null);
      try {
        const res = await fetch("/api/groceries/doordash/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ daysBack }),
        });
        const data = await res.json();
        if (!res.ok) {
          setBannerError(data.error || "DoorDash Gmail sync failed.");
          return;
        }
        if (data.overview) {
          setOverview(data.overview as GroceryAnalyticsOverview);
        }
        setReceipts([]);
        if (data.result?.summary) {
          setStatusNotice(String(data.result.summary));
        }
      } catch {
        setBannerError("Network error while syncing DoorDash from Gmail.");
      } finally {
        setIsSyncingGmail(false);
      }
    },
    [isSyncingGmail]
  );

  // Run an initial 120-day sync automatically right after connecting Gmail
  const didInitialConnectSyncRef = useRef<boolean>(false);
  useEffect(() => {
    if (!gmailConnectedJustNow || didInitialConnectSyncRef.current) return;
    didInitialConnectSyncRef.current = true;
    window.history.replaceState({}, "", "/groceries");
    if (!overview.gmailSync.connected) return;
    const timer = setTimeout(() => {
      void handleSyncDoorDashGmail(120);
    }, 0);
    return () => clearTimeout(timer);
  }, [gmailConnectedJustNow, handleSyncDoorDashGmail, overview.gmailSync.connected]);

  const handleDisconnectGmail = useCallback(async () => {
    setIsSyncingGmail(true);
    setBannerError(null);
    try {
      const res = await fetch("/api/groceries/doordash/sync", {
        method: "DELETE",
      });
      const data = await res.json();
      if (res.ok && data.overview) {
        setOverview(data.overview as GroceryAnalyticsOverview);
        setStatusNotice("Disconnected Gmail sync token.");
      }
    } finally {
      setIsSyncingGmail(false);
    }
  }, []);

  const handleLoadDemo = useCallback(async () => {
    if (isDemoBusy) return;
    setIsDemoBusy(true);
    setBannerError(null);
    try {
      const res = await fetch("/api/groceries/demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data.error || "Failed to load sample data.");
        return;
      }
      setOverview(data.overview as GroceryAnalyticsOverview);
      setReceipts([]);
      setStatusNotice(
        `Loaded ${data.seededCount} sample grocery receipts across the past 3 months + current MTD. Real uploads remain separate and safe.`
      );
    } finally {
      setIsDemoBusy(false);
    }
  }, [isDemoBusy]);

  const handleClearDemo = useCallback(async () => {
    if (isDemoBusy) return;
    setIsDemoBusy(true);
    setBannerError(null);
    try {
      const res = await fetch("/api/groceries/demo", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setBannerError(data.error || "Failed to clear sample data.");
        return;
      }
      setOverview(data.overview as GroceryAnalyticsOverview);
      setReceipts([]);
      setStatusNotice(
        `Cleared ${data.clearedCount} sample receipts. Any real uploaded receipts were preserved.`
      );
    } finally {
      setIsDemoBusy(false);
    }
  }, [isDemoBusy]);

  const handleReceiptsCommitted = useCallback(
    (
      committedReceipts: GroceryReceipt[],
      nextOverview: GroceryAnalyticsOverview,
      options?: { stayInUpload?: boolean }
    ) => {
      setOverview(nextOverview);
      setReceipts([]);
      setEditingReceipt(null);
      if (!options?.stayInUpload) {
        setActiveTab("dashboard");
      }
      if (committedReceipts.length === 1) {
        const receipt = committedReceipts[0];
        setStatusNotice(
          `Committed ${receipt.storeName} (${receipt.purchaseDate}) · ${formatDollars(
            receipt.totalCents
          )} (${receipt.items.length} items) to SQLite ledger.`
        );
      } else {
        const totalCents = committedReceipts.reduce(
          (sum, r) => sum + r.totalCents,
          0
        );
        const totalItems = committedReceipts.reduce(
          (sum, r) => sum + r.items.length,
          0
        );
        setStatusNotice(
          `Committed ${committedReceipts.length} separate grocery purchases totaling ${formatDollars(
            totalCents
          )} (${totalItems} items) to SQLite ledger.`
        );
      }
    },
    []
  );

  const handleToggleTravel = useCallback(
    async (id: number, nextIsTravel: boolean) => {
      setTogglingTravelId(id);
      setBannerError(null);
      try {
        const res = await fetch(`/api/groceries/receipts/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isTravel: nextIsTravel }),
        });
        const data = await res.json();
        if (!res.ok) {
          setBannerError(data.error || "Failed to update travel status.");
          return;
        }
        if (data.overview) {
          setOverview(data.overview as GroceryAnalyticsOverview);
        }
        if (data.receipt) {
          const updated = data.receipt as GroceryReceipt;
          setReceipts((prev) =>
            prev.map((r) => (r.id === updated.id ? updated : r))
          );
          setStatusNotice(
            nextIsTravel
              ? `Marked ${updated.storeName} (${updated.purchaseDate}) as a Travel purchase — excluded from monthly budget.`
              : `Moved ${updated.storeName} (${updated.purchaseDate}) back into your monthly budget.`
          );
        }
      } catch {
        setBannerError("Network error updating travel purchase flag.");
      } finally {
        setTogglingTravelId(null);
      }
    },
    []
  );

  const handleDeleteReceipt = useCallback(async (id: number) => {
    setBannerError(null);
    const res = await fetch(`/api/groceries/receipts/${id}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      setBannerError(data.error || "Failed to delete receipt.");
      return;
    }
    setOverview(data.overview as GroceryAnalyticsOverview);
    setReceipts((prev) => prev.filter((r) => r.id !== id));
    setStatusNotice(`Deleted receipt #${id} from database.`);
  }, []);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  };

  const initials = getInitials(user.name, user.email);
  const { currentMonthSummary: cur, threeMonthSummary: threeMo } = overview;

  return (
    <div className="fui-chroma-grid relative min-h-screen w-full p-3 sm:p-4 lg:p-5">
      <div className="fui-grunge-overlay" aria-hidden="true" />
      <div className="fui-grain-layer" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1620px] flex-col">
        {/* Top Command Bar */}
        <header className="mb-4 pb-3">
          <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/"
                className="fui-white-pill rounded-[2px] px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.2em] transition-opacity hover:opacity-90"
              >
                ← CONTROL TOWER
              </Link>

              <div className="hidden items-center gap-2 sm:flex" aria-hidden="true">
                <span className="h-4 w-4 border-2 border-[#3cc9e8]/75" />
                <span className="h-4 w-1.5 bg-[#3cc9e8]" />
              </div>

              <nav className="flex flex-wrap items-center gap-1.5 border-l border-[#3cc9e8]/20 pl-3">
                {GROCERY_TABS.map((tab) => {
                  const isActive = tab.id === activeTab;
                  const isRed = tab.accent === "red";
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectTab(tab.id)}
                      className={`group relative flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] transition-all ${
                        isActive
                          ? isRed
                            ? "border-[#ed6748]/80 bg-[#ed6748]/14 text-[#ffb19d]"
                            : "border-[#3cc9e8]/80 bg-[#3cc9e8]/10 text-[#ddf4f9]"
                          : "border-transparent bg-transparent text-[#5e737a] hover:border-[#3cc9e8]/25 hover:text-[#a8c4c9]"
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 ${
                          isActive
                            ? isRed
                              ? "bg-[#ed6748]"
                              : "bg-[#3cc9e8]"
                            : "bg-[#2b3b40] group-hover:bg-[#3cc9e8]/60"
                        }`}
                      />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 xl:justify-end">
              <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.16em]">
                <span className="text-[#566b72]">PROVISIONS // GROCERIES</span>
                <span className="chroma-teal">
                  {overview.geminiConfigured ? "GEMINI OCR READY" : "MANUAL OCR"}
                </span>
                <span className="text-[#4a5c63]">|</span>
                <span className="text-[#789198]">{clockText}</span>
              </div>

              <div className="flex items-center gap-2 border-l border-[#3cc9e8]/20 pl-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center border border-[#3cc9e8]/45 bg-[#0c161d] font-mono text-[9px] font-semibold text-[#ddf4f9]">
                    {initials}
                  </span>
                  <div className="hidden text-left sm:block">
                    <div className="max-w-[140px] truncate font-mono text-[9px] tracking-[0.12em] text-[#ddf4f9]">
                      {user.name}
                    </div>
                    <div className="max-w-[140px] truncate font-mono text-[8px] text-[#5c727a]">
                      {user.email}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                  className="border border-[#ed6748]/40 px-2 py-1 font-mono text-[9px] tracking-[0.14em] text-[#ed6748] transition-colors hover:bg-[#ed6748] hover:text-[#05080a] disabled:opacity-50"
                >
                  {isSigningOut ? "EXIT..." : "SIGN OUT"}
                </button>
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full border border-[#3cc9e8]/70" />
            <div className="fui-hairline flex-1" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9]/80" />
          </div>
        </header>

        {/* Action & Dual-Budget Telemetry Strip */}
        <section className="fui-zone mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
            <button
              type="button"
              onClick={() => handleSelectTab("dashboard")}
              className="text-[#6d848c] hover:text-[#ddf4f9]"
            >
              GROCERIES:{" "}
              <span
                className={
                  cur.overageCents > 0 ? "text-[#ed6748]" : "chroma-teal"
                }
              >
                {formatWholeDollars(cur.spendCents)} /{" "}
                {formatWholeDollars(overview.monthlyBudgetCents)}
              </span>
            </button>
            <span className="text-[#3cc9e8]/30">|</span>
            <button
              type="button"
              onClick={() => handleSelectTab("doordash")}
              className="text-[#6d848c] hover:text-[#ddf4f9]"
            >
              DOORDASH:{" "}
              <span
                className={
                  overview.doordash.currentMonthSummary.overageCents > 0
                    ? "text-[#ed6748]"
                    : "chroma-teal"
                }
              >
                {formatWholeDollars(
                  overview.doordash.currentMonthSummary.spendCents
                )}{" "}
                / {formatWholeDollars(overview.doordash.monthlyBudgetCents)}
              </span>
            </button>
            <span className="text-[#3cc9e8]/30">|</span>
            <span className="text-[#6d848c]">
              RECORDS:{" "}
              <span className="text-[#ddf4f9]">
                {overview.totalReceiptsCount + overview.doordash.totalOrdersCount}
              </span>
            </span>
            {overview.gmailSync.connected && (
              <>
                <span className="text-[#3cc9e8]/30">|</span>
                <button
                  type="button"
                  onClick={() => setAutoPollEnabled((prev) => !prev)}
                  className={`flex items-center gap-1.5 border px-2 py-0.5 text-[9px] tracking-[0.14em] transition-colors ${
                    autoPollEnabled
                      ? "border-[#3cc9e8]/45 bg-[#3cc9e8]/10 text-[#4bd0ec]"
                      : "border-[#3cc9e8]/20 text-[#5e747c] hover:text-[#a8c4c9]"
                  }`}
                  title="Automatically checks Gmail for new DoorDash emails every 30s while this tab is active (plus 2h server background sync)"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      autoPollEnabled
                        ? "bg-[#3cc9e8] animate-fui-pulse"
                        : "bg-[#4a5f66]"
                    }`}
                  />
                  <span>
                    {isPollingGmail
                      ? "CHECKING GMAIL..."
                      : autoPollEnabled
                        ? "LIVE GMAIL 30S"
                        : "GMAIL POLL PAUSED"}
                  </span>
                </button>
              </>
            )}
            {overview.hasDemoData && (
              <>
                <span className="text-[#3cc9e8]/30">|</span>
                <span className="border border-[#f59d62]/50 bg-[#f59d62]/12 px-2 py-0.5 text-[9px] text-[#ffd0a6]">
                  SAMPLE DATA ACTIVE
                </span>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {overview.hasDemoData ? (
              <button
                type="button"
                disabled={isDemoBusy}
                onClick={() => void handleClearDemo()}
                className="border border-[#f59d62]/50 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#ffd0a6] hover:bg-[#f59d62] hover:text-[#05080a] disabled:opacity-50"
              >
                {isDemoBusy ? "CLEARING..." : "CLEAR SAMPLE DATA"}
              </button>
            ) : (
              <button
                type="button"
                disabled={isDemoBusy}
                onClick={() => void handleLoadDemo()}
                className="border border-[#3cc9e8]/40 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
              >
                {isDemoBusy ? "LOADING..." : "LOAD 3-MO SAMPLE DATA"}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setEditingReceipt(null);
                setActiveTab("upload");
              }}
              className="fui-chamfer border border-[#ed6748] bg-[#ed6748]/18 px-3.5 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ffd6cb] hover:bg-[#ed6748] hover:text-[#05080a]"
            >
              + UPLOAD RECEIPTS
            </button>
          </div>
        </section>

        {statusNotice && (
          <div className="mb-4 flex items-center justify-between border border-[#3cc9e8]/55 bg-[#3cc9e8]/12 px-4 py-2 font-mono text-xs text-[#ddf4f9]">
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="ml-4 text-[10px] underline"
            >
              DISMISS
            </button>
          </div>
        )}

        {bannerError && (
          <div className="mb-4 flex items-center justify-between border border-[#ed6748]/60 bg-[#ed6748]/14 px-4 py-2 font-mono text-xs text-[#ff9d86]">
            <span>{bannerError}</span>
            <button
              type="button"
              onClick={() => setBannerError(null)}
              className="ml-4 text-[10px] underline"
            >
              DISMISS
            </button>
          </div>
        )}

        {/* Active View */}
        <main className="flex flex-col gap-4">
          {activeTab === "dashboard" && (
            <>
              {/* Top 6-Card KPI Telemetry Strip */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <div className="fui-zone p-3.5">
                  <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
                    CURRENT MONTH SPEND
                  </div>
                  <div
                    className={`mt-1 font-sans text-2xl font-light ${
                      cur.status === "over_limit" ? "chroma-red" : "chroma-teal"
                    }`}
                  >
                    {formatDollars(cur.spendCents)}
                  </div>
                  <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
                    {cur.utilizationPct}% OF{" "}
                    {formatWholeDollars(overview.monthlyBudgetCents)}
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
                      cur.projectedEndOfMonthCents > overview.monthlyBudgetCents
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
                    AVG BASKET (MTD)
                  </div>
                  <div className="chroma-teal mt-1 font-sans text-2xl font-light">
                    {formatDollars(cur.avgBasketCents)}
                  </div>
                  <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
                    {cur.tripCount} TRIPS · {cur.itemCount} ITEMS
                  </div>
                </div>

                <div className="fui-zone p-3.5">
                  <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
                    TOP CATEGORY
                  </div>
                  <div className="chroma-white mt-1 truncate font-sans text-xl font-light">
                    {overview.categoryTrends[0]?.label ?? "—"}
                  </div>
                  <div className="mt-0.5 font-mono text-[9px] text-[#789198]">
                    {overview.categoryTrends[0]
                      ? `${overview.categoryTrends[0].currentMonthSharePct}% OF MTD SPEND`
                      : "NO ITEMS YET"}
                  </div>
                </div>
              </div>

              {/* PRIMARY REQUIRED GRAPHS: Side-by-Side Flagship Row */}
              <div className="grid grid-cols-1 gap-4 2xl:grid-cols-2">
                <BudgetLimitChart
                  overview={overview}
                  onUpdateBudget={handleUpdateBudget}
                />

                <ThreeMonthPerformanceChart
                  overview={overview}
                  onSelectMonthFilter={(ym) => {
                    setChannelFilter("grocery");
                    setMonthFilter(ym);
                    setActiveTab("ledger");
                    if (receipts.length === 0) void refreshReceipts();
                  }}
                />
              </div>

              {/* Trends & Buying Decisions Matrix */}
              <SpendingTrendsPanel
                overview={overview}
                onFilterStore={(store) => {
                  setChannelFilter("grocery");
                  setStoreFilter(store);
                  setActiveTab("ledger");
                  if (receipts.length === 0) void refreshReceipts();
                }}
                onFilterCategoryMonth={(category, monthYm) => {
                  setChannelFilter("grocery");
                  setMonthFilter(monthYm);
                  setStoreFilter("");
                  setCategoryFilter(category);
                  setActiveTab("ledger");
                  if (receipts.length === 0) void refreshReceipts();
                }}
              />
            </>
          )}

          {activeTab === "doordash" && (
            <DoorDashDashboard
              overview={overview}
              isSyncingGmail={isSyncingGmail}
              isPollingGmail={isPollingGmail}
              autoPollEnabled={autoPollEnabled}
              togglingTravelId={togglingTravelId}
              onToggleAutoPoll={() => setAutoPollEnabled((prev) => !prev)}
              onSyncGmail={handleSyncDoorDashGmail}
              onDisconnectGmail={handleDisconnectGmail}
              onUpdateBudget={handleUpdateDoorDashBudget}
              onToggleTravel={handleToggleTravel}
              onSelectMonthFilter={(ym) => {
                setChannelFilter("doordash");
                setTravelFilter("budgeted");
                setMonthFilter(ym);
                setStoreFilter("");
                setCategoryFilter("all");
                setActiveTab("ledger");
                if (receipts.length === 0) void refreshReceipts();
              }}
              onFilterMerchant={(merchant) => {
                setChannelFilter("doordash");
                setTravelFilter("all");
                setStoreFilter(merchant);
                setMonthFilter("");
                setCategoryFilter("all");
                setActiveTab("ledger");
                if (receipts.length === 0) void refreshReceipts();
              }}
              onViewTravelLedger={() => {
                setChannelFilter("doordash");
                setTravelFilter("travel");
                setMonthFilter("");
                setStoreFilter("");
                setCategoryFilter("all");
                setActiveTab("ledger");
                if (receipts.length === 0) void refreshReceipts();
              }}
            />
          )}

          {activeTab === "upload" && (
            <ReceiptUploadConsole
              key={editingReceipt?.id ?? "new-receipt"}
              todayDate={overview.todayDate}
              geminiConfigured={overview.geminiConfigured}
              editingReceipt={editingReceipt}
              onClearEditing={() => setEditingReceipt(null)}
              onReceiptsCommitted={handleReceiptsCommitted}
            />
          )}

          {activeTab === "ledger" && (
            <ReceiptLedger
              receipts={receipts}
              isLoading={isLoadingReceipts}
              channelFilter={channelFilter}
              travelFilter={travelFilter}
              monthFilter={monthFilter}
              storeFilter={storeFilter}
              categoryFilter={categoryFilter}
              togglingTravelId={togglingTravelId}
              onChangeChannelFilter={setChannelFilter}
              onChangeTravelFilter={setTravelFilter}
              onChangeMonthFilter={setMonthFilter}
              onChangeStoreFilter={setStoreFilter}
              onChangeCategoryFilter={setCategoryFilter}
              onToggleTravel={handleToggleTravel}
              onEditReceipt={(receipt) => {
                setEditingReceipt(receipt);
                setActiveTab("upload");
              }}
              onDeleteReceipt={handleDeleteReceipt}
            />
          )}

          {activeTab === "trends" && (
            <div className="flex flex-col gap-4">
              <ThreeMonthPerformanceChart
                overview={overview}
                onSelectMonthFilter={(ym) => {
                  setMonthFilter(ym);
                  setActiveTab("ledger");
                  if (receipts.length === 0) void refreshReceipts();
                }}
              />
              <SpendingTrendsPanel
                overview={overview}
                onFilterStore={(store) => {
                  setStoreFilter(store);
                  setActiveTab("ledger");
                  if (receipts.length === 0) void refreshReceipts();
                }}
                onFilterCategoryMonth={(category, monthYm) => {
                  setMonthFilter(monthYm);
                  setStoreFilter("");
                  setCategoryFilter(category);
                  setActiveTab("ledger");
                  if (receipts.length === 0) void refreshReceipts();
                }}
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
