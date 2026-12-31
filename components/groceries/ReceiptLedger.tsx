"use client";

import { useMemo, useState } from "react";
import {
  CATEGORY_META,
  GROCERY_CATEGORIES,
  type GroceryCategory,
  type GroceryReceipt,
  type PurchaseChannel,
} from "@/lib/groceries/types";
import { buildReceiptsCsv, formatDollars } from "./format";

interface ReceiptLedgerProps {
  receipts: GroceryReceipt[];
  isLoading: boolean;
  channelFilter: PurchaseChannel | "all";
  travelFilter: "all" | "budgeted" | "travel";
  monthFilter: string;
  storeFilter: string;
  categoryFilter: GroceryCategory | "all";
  togglingTravelId: number | null;
  onChangeChannelFilter: (channel: PurchaseChannel | "all") => void;
  onChangeTravelFilter: (travel: "all" | "budgeted" | "travel") => void;
  onChangeMonthFilter: (month: string) => void;
  onChangeStoreFilter: (store: string) => void;
  onChangeCategoryFilter: (category: GroceryCategory | "all") => void;
  onToggleTravel: (id: number, nextIsTravel: boolean) => Promise<void>;
  onEditReceipt: (receipt: GroceryReceipt) => void;
  onDeleteReceipt: (id: number) => Promise<void>;
}

export function ReceiptLedger({
  receipts,
  isLoading,
  channelFilter,
  travelFilter,
  monthFilter,
  storeFilter,
  categoryFilter,
  togglingTravelId,
  onChangeChannelFilter,
  onChangeTravelFilter,
  onChangeMonthFilter,
  onChangeStoreFilter,
  onChangeCategoryFilter,
  onToggleTravel,
  onEditReceipt,
  onDeleteReceipt,
}: ReceiptLedgerProps) {
  const [search, setSearch] = useState<string>("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const r of receipts) set.add(r.purchaseMonth);
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [receipts]);

  const availableStores = useMemo(() => {
    const byNorm = new Map<string, string>();
    for (const r of receipts) {
      if (!byNorm.has(r.normalizedStore)) {
        byNorm.set(r.normalizedStore, r.storeName);
      }
    }
    return Array.from(byNorm.entries())
      .map(([normalizedStore, storeName]) => ({ normalizedStore, storeName }))
      .sort((a, b) => a.storeName.localeCompare(b.storeName));
  }, [receipts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const storeFilterLower = storeFilter.trim().toLowerCase();
    return receipts.filter((r) => {
      if (channelFilter !== "all" && r.channel !== channelFilter) return false;
      if (travelFilter === "travel" && !r.isTravel) return false;
      if (travelFilter === "budgeted" && r.isTravel) return false;
      if (monthFilter && r.purchaseMonth !== monthFilter) return false;
      if (
        storeFilterLower &&
        r.normalizedStore !== storeFilterLower &&
        r.storeName.toLowerCase() !== storeFilterLower
      ) {
        return false;
      }
      if (
        categoryFilter !== "all" &&
        !r.items.some((i) => i.category === categoryFilter)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        r.storeName.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q) ||
        r.items.some(
          (i) =>
            i.name.toLowerCase().includes(q) ||
            i.rawName.toLowerCase().includes(q)
        )
      );
    });
  }, [categoryFilter, channelFilter, monthFilter, receipts, search, storeFilter, travelFilter]);

  const selectedReceipt =
    filtered.find((r) => r.id === selectedId) ?? filtered[0] ?? null;

  const filteredTotalCents = filtered.reduce((s, r) => s + r.totalCents, 0);

  const handleExportCsv = () => {
    const csv = buildReceiptsCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `controltower-groceries-${monthFilter || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    try {
      await onDeleteReceipt(id);
      if (selectedId === id) setSelectedId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Filter & Search Bar */}
      <section className="fui-zone p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={channelFilter}
              onChange={(e) =>
                onChangeChannelFilter(e.target.value as PurchaseChannel | "all")
              }
              className="border border-[#3cc9e8]/28 bg-[#06090c] px-2.5 py-1.5 font-mono text-[10px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
            >
              <option value="all">ALL CHANNELS</option>
              <option value="grocery">GROCERIES</option>
              <option value="doordash">DOORDASH</option>
            </select>

            <select
              value={travelFilter}
              onChange={(e) =>
                onChangeTravelFilter(
                  e.target.value as "all" | "budgeted" | "travel"
                )
              }
              className="border border-[#3cc9e8]/28 bg-[#06090c] px-2.5 py-1.5 font-mono text-[10px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
            >
              <option value="all">BUDGETED + TRAVEL</option>
              <option value="budgeted">BUDGETED ONLY</option>
              <option value="travel">TRAVEL ONLY</option>
            </select>

            <select
              value={monthFilter}
              onChange={(e) => onChangeMonthFilter(e.target.value)}
              className="border border-[#3cc9e8]/28 bg-[#06090c] px-2.5 py-1.5 font-mono text-[10px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
            >
              <option value="">ALL MONTHS</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>

            <select
              value={storeFilter}
              onChange={(e) => onChangeStoreFilter(e.target.value)}
              className="border border-[#3cc9e8]/28 bg-[#06090c] px-2.5 py-1.5 font-mono text-[10px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
            >
              <option value="">ALL STORES</option>
              {availableStores.map((s) => (
                <option key={s.normalizedStore} value={s.storeName}>
                  {s.storeName}
                </option>
              ))}
            </select>

            <select
              value={categoryFilter}
              onChange={(e) =>
                onChangeCategoryFilter(e.target.value as GroceryCategory | "all")
              }
              className="border border-[#3cc9e8]/28 bg-[#06090c] px-2.5 py-1.5 font-mono text-[10px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
            >
              <option value="all">ALL CATEGORIES</option>
              {GROCERY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_META[c].label}
                </option>
              ))}
            </select>

            {(channelFilter !== "all" ||
              travelFilter !== "all" ||
              monthFilter ||
              storeFilter ||
              categoryFilter !== "all" ||
              search) && (
              <button
                type="button"
                onClick={() => {
                  onChangeChannelFilter("all");
                  onChangeTravelFilter("all");
                  onChangeMonthFilter("");
                  onChangeStoreFilter("");
                  onChangeCategoryFilter("all");
                  setSearch("");
                }}
                className="border border-[#ed6748]/40 px-2 py-1.5 font-mono text-[9px] text-[#ed6748] hover:bg-[#ed6748]/15"
              >
                RESET FILTERS
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search store, item, or note..."
              className="w-full border border-[#3cc9e8]/28 bg-[#06090c] px-3 py-1.5 font-mono text-xs text-[#ddf4f9] placeholder:text-[#4e646c] focus:border-[#3cc9e8] focus:outline-none sm:w-64"
            />
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={handleExportCsv}
              className="border border-[#3cc9e8]/45 px-3 py-1.5 font-mono text-[9px] tracking-[0.14em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-40"
            >
              EXPORT CSV
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#3cc9e8]/14 pt-2.5 font-mono text-[10px] text-[#6d848c]">
          <span>
            SHOWING <span className="text-[#ddf4f9]">{filtered.length}</span>{" "}
            RECEIPTS
          </span>
          <span>
            FILTERED TOTAL:{" "}
            <span className="chroma-teal">
              {formatDollars(filteredTotalCents)}
            </span>
          </span>
        </div>
      </section>

      {/* Split View: Receipt List (Left) + Inspector (Right) */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_440px]">
        {/* Receipt List */}
        <section className="fui-zone p-4">
          {isLoading ? (
            <div className="py-12 text-center font-mono text-xs text-[#6d848c]">
              LOADING RECEIPT LEDGER...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center font-mono text-xs text-[#6d848c]">
              NO RECEIPTS MATCH CURRENT FILTERS.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#3cc9e8]/22 font-mono text-[9px] tracking-[0.18em] text-[#627a82]">
                    <th className="py-2 pr-3">DATE</th>
                    <th className="px-2 py-2">STORE</th>
                    <th className="px-2 py-2">ITEMS</th>
                    <th className="px-2 py-2">SOURCE</th>
                    <th className="py-2 pl-2 text-right">TOTAL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#3cc9e8]/10 text-xs">
                  {filtered.map((r) => {
                    const isSelected = selectedReceipt?.id === r.id;
                    return (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedId(r.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-[#3cc9e8]/12"
                            : "hover:bg-[#3cc9e8]/[0.04]"
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#8ba5ad]">
                          {r.purchaseDate}
                        </td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="font-sans text-sm font-medium text-[#e4f6fa]">
                              {r.storeName}
                            </span>
                            {r.channel === "doordash" && (
                              <span className="border border-[#3cc9e8]/55 bg-[#3cc9e8]/12 px-1 py-0.5 font-mono text-[8px] text-[#4bd0ec]">
                                DOORDASH
                              </span>
                            )}
                            {r.isTravel && (
                              <span className="border border-[#ddf4f9]/55 bg-[#ddf4f9]/12 px-1 py-0.5 font-mono text-[8px] text-[#ddf4f9]">
                                TRAVEL
                              </span>
                            )}
                            {r.isDemo && (
                              <span className="border border-[#f59d62]/45 px-1 py-0.5 font-mono text-[8px] text-[#ffd0a6]">
                                DEMO
                              </span>
                            )}
                            {r.imageFilename && (
                              <span className="border border-[#3cc9e8]/30 px-1 py-0.5 font-mono text-[8px] text-[#4bd0ec]">
                                IMG
                              </span>
                            )}
                          </div>
                          {r.notes && (
                            <div className="mt-0.5 truncate max-w-xs font-mono text-[10px] text-[#5e747c]">
                              {r.notes}
                            </div>
                          )}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-[11px] text-[#789198]">
                          {r.items.length || r.itemCount}
                        </td>
                        <td className="px-2 py-2.5 font-mono text-[9px] uppercase text-[#5e747c]">
                          {r.extractionSource}
                        </td>
                        <td className="py-2.5 pl-2 text-right font-mono text-xs font-semibold text-[#ddf4f9]">
                          {formatDollars(r.totalCents)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right: Receipt Detail Inspector */}
        <aside className="fui-zone flex flex-col p-4">
          {!selectedReceipt ? (
            <div className="flex flex-1 items-center justify-center py-12 font-mono text-xs text-[#5e747c]">
              SELECT A RECEIPT TO INSPECT LINE ITEMS
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-2 border-b border-[#3cc9e8]/18 pb-3">
                <div>
                  <div className="font-mono text-[9px] tracking-[0.18em] text-[#5e747c]">
                    RECEIPT #{selectedReceipt.id} · {selectedReceipt.purchaseDate}
                  </div>
                  <h3 className="mt-0.5 font-sans text-lg font-medium text-[#e4f6fa]">
                    {selectedReceipt.storeName}
                  </h3>
                  {(selectedReceipt.storeLocation || selectedReceipt.paymentMethod) && (
                    <div className="mt-0.5 font-mono text-[10px] text-[#6d848c]">
                      {[selectedReceipt.storeLocation, selectedReceipt.paymentMethod]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={togglingTravelId === selectedReceipt.id}
                    onClick={() =>
                      void onToggleTravel(
                        selectedReceipt.id,
                        !selectedReceipt.isTravel
                      )
                    }
                    className={`border px-2.5 py-1 font-mono text-[9px] tracking-[0.12em] disabled:opacity-50 ${
                      selectedReceipt.isTravel
                        ? "border-[#ddf4f9]/70 bg-[#ddf4f9]/15 text-[#ddf4f9] hover:border-[#3cc9e8] hover:text-[#4bd0ec]"
                        : "border-[#3cc9e8]/35 text-[#8ba5ad] hover:border-[#ddf4f9]/65 hover:text-[#ddf4f9]"
                    }`}
                  >
                    {togglingTravelId === selectedReceipt.id
                      ? "..."
                      : selectedReceipt.isTravel
                        ? "TRAVEL · EXCLUDED"
                        : "MARK TRAVEL"}
                  </button>
                  <button
                    type="button"
                    onClick={() => onEditReceipt(selectedReceipt)}
                    className="border border-[#3cc9e8]/45 px-2.5 py-1 font-mono text-[9px] tracking-[0.12em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                  >
                    EDIT
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === selectedReceipt.id}
                    onClick={() => void handleDelete(selectedReceipt.id)}
                    className="border border-[#ed6748]/45 px-2.5 py-1 font-mono text-[9px] tracking-[0.12em] text-[#ed6748] hover:bg-[#ed6748] hover:text-[#05080a] disabled:opacity-50"
                  >
                    {deletingId === selectedReceipt.id ? "..." : "DELETE"}
                  </button>
                </div>
              </div>

              {/* Totals Summary */}
              <div className="grid grid-cols-4 gap-2 border border-[#3cc9e8]/14 bg-[#070b0f]/90 p-2.5 font-mono text-[10px]">
                <div>
                  <div className="text-[8px] text-[#5e747c]">SUBTOTAL</div>
                  <div className="text-[#c8dce2]">
                    {formatDollars(selectedReceipt.subtotalCents)}
                  </div>
                </div>
                <div>
                  <div className="text-[8px] text-[#5e747c]">TAX</div>
                  <div className="text-[#c8dce2]">
                    {formatDollars(selectedReceipt.taxCents)}
                  </div>
                </div>
                <div>
                  <div className="text-[8px] text-[#4bd0ec]">SAVED</div>
                  <div className="text-[#ddf4f9]">
                    -{formatDollars(selectedReceipt.discountCents)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[8px] text-[#ed6748]">TOTAL</div>
                  <div className="font-semibold text-[#e4f6fa]">
                    {formatDollars(selectedReceipt.totalCents)}
                  </div>
                </div>
              </div>

              {/* Optional DoorDash Fees & Tip Breakdown */}
              {(selectedReceipt.deliveryFeeCents > 0 ||
                selectedReceipt.serviceFeeCents > 0 ||
                selectedReceipt.tipCents > 0) && (
                <div className="grid grid-cols-3 gap-2 border border-[#3cc9e8]/14 bg-[#060a0e] p-2 font-mono text-[10px]">
                  <div>
                    <div className="text-[8px] text-[#5e747c]">DELIVERY FEE</div>
                    <div className="text-[#c8dce2]">
                      {formatDollars(selectedReceipt.deliveryFeeCents)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[8px] text-[#5e747c]">SERVICE FEE</div>
                    <div className="text-[#c8dce2]">
                      {formatDollars(selectedReceipt.serviceFeeCents)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-[8px] text-[#4bd0ec]">DASHER TIP</div>
                    <div className="text-[#ddf4f9]">
                      {formatDollars(selectedReceipt.tipCents)}
                    </div>
                  </div>
                </div>
              )}

              {/* Attached Receipt Image Thumbnail */}
              {selectedReceipt.imageFilename && (
                <div className="border border-[#3cc9e8]/18 bg-[#05080a] p-2">
                  <div className="mb-1.5 flex items-center justify-between font-mono text-[8px] tracking-[0.16em] text-[#6d848c]">
                    <span>ATTACHED RECEIPT ARTIFACT</span>
                    <a
                      href={`/api/groceries/uploads?file=${encodeURIComponent(
                        selectedReceipt.imageFilename
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#4bd0ec] hover:underline"
                    >
                      OPEN FULL ↗
                    </a>
                  </div>
                  {selectedReceipt.imageMime === "application/pdf" ? (
                    <a
                      href={`/api/groceries/uploads?file=${encodeURIComponent(
                        selectedReceipt.imageFilename
                      )}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block py-4 text-center font-mono text-[10px] text-[#4bd0ec] underline"
                    >
                      VIEW ATTACHED PDF RECEIPT ↗
                    </a>
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`/api/groceries/uploads?file=${encodeURIComponent(
                        selectedReceipt.imageFilename
                      )}`}
                      alt={`Receipt from ${selectedReceipt.storeName}`}
                      className="max-h-48 w-full object-contain bg-black"
                    />
                  )}
                </div>
              )}

              {/* Line Items List */}
              <div className="max-h-[420px] space-y-1.5 overflow-y-auto pr-1">
                {selectedReceipt.items.map((item) => {
                  const meta = CATEGORY_META[item.category];
                  return (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 border border-[#3cc9e8]/12 bg-[#070b0f]/80 px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-1.5 w-1.5 shrink-0"
                            style={{ backgroundColor: meta.color }}
                          />
                          <span className="truncate font-sans text-xs text-[#e4f6fa]">
                            {item.name}
                          </span>
                          {item.isOrganic && (
                            <span className="border border-[#3cc9e8]/45 px-1 font-mono text-[7px] text-[#4bd0ec]">
                              ORG
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 font-mono text-[9px] text-[#5e747c]">
                          {meta.shortLabel} · {item.quantity} {item.unit} ×{" "}
                          {formatDollars(item.unitPriceCents)}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs text-[#ddf4f9]">
                        {formatDollars(item.totalPriceCents)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
