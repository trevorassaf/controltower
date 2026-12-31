"use client";

import { useRef, useState } from "react";
import {
  CATEGORY_META,
  GROCERY_CATEGORIES,
  type ExtractedReceiptDraft,
  type GroceryAnalyticsOverview,
  type GroceryCategory,
  type GroceryReceipt,
  type PurchaseChannel,
} from "@/lib/groceries/types";
import { formatDollars } from "./format";

interface EditableItemRow {
  clientId: string;
  rawName: string;
  name: string;
  category: GroceryCategory;
  quantity: string;
  unit: string;
  unitPriceDollars: string;
  totalPriceDollars: string;
  isOrganic: boolean;
}

interface StagingReceiptDraft {
  draftId: string;
  channel: PurchaseChannel;
  storeName: string;
  storeLocation: string;
  purchaseDate: string;
  dateSource: "ocr" | "exif" | "today_fallback" | null;
  exifDateTag: string | null;
  receiptRegionLabel: string | null;
  sourceFileName: string | null;
  paymentMethod: string;
  subtotalDollars: string;
  taxDollars: string;
  deliveryFeeDollars: string;
  serviceFeeDollars: string;
  tipDollars: string;
  discountDollars: string;
  totalDollars: string;
  notes: string;
  isTravel: boolean;
  imageFilename: string | null;
  imageMime: string | null;
  extractionSource: "gemini" | "manual";
  confidence: number | null;
  warnings: string[];
  items: EditableItemRow[];
}

interface ReceiptUploadConsoleProps {
  todayDate: string;
  geminiConfigured: boolean;
  editingReceipt: GroceryReceipt | null;
  onClearEditing: () => void;
  onReceiptsCommitted: (
    receipts: GroceryReceipt[],
    overview: GroceryAnalyticsOverview,
    options?: { stayInUpload?: boolean }
  ) => void;
}

function makeClientId(prefix = "row"): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function centsToInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

function inputToCents(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

function draftFromExtracted(d: ExtractedReceiptDraft): StagingReceiptDraft {
  return {
    draftId: makeClientId("draft"),
    channel: "grocery",
    storeName: d.storeName,
    storeLocation: d.storeLocation,
    purchaseDate: d.purchaseDate,
    dateSource: d.dateSource ?? null,
    exifDateTag: d.exifDateTag ?? null,
    receiptRegionLabel: d.receiptRegionLabel ?? null,
    sourceFileName: d.sourceFileName ?? null,
    paymentMethod: d.paymentMethod,
    subtotalDollars: centsToInput(d.subtotalCents),
    taxDollars: centsToInput(d.taxCents),
    deliveryFeeDollars: "0.00",
    serviceFeeDollars: "0.00",
    tipDollars: "0.00",
    discountDollars: centsToInput(d.discountCents),
    totalDollars: centsToInput(d.totalCents),
    notes: d.notes,
    isTravel: false,
    imageFilename: d.imageFilename,
    imageMime: d.imageMime,
    extractionSource: d.extractionSource,
    confidence: d.extractionConfidence,
    warnings: d.warnings,
    items: d.items.map((it) => ({
      clientId: makeClientId("item"),
      rawName: it.rawName,
      name: it.name,
      category: it.category,
      quantity: String(it.quantity),
      unit: it.unit || "ea",
      unitPriceDollars: centsToInput(it.unitPriceCents),
      totalPriceDollars: centsToInput(it.totalPriceCents),
      isOrganic: Boolean(it.isOrganic),
    })),
  };
}

function draftFromExistingReceipt(r: GroceryReceipt): StagingReceiptDraft {
  return {
    draftId: `edit-${r.id}`,
    channel: r.channel,
    storeName: r.storeName,
    storeLocation: r.storeLocation,
    purchaseDate: r.purchaseDate,
    dateSource: null,
    exifDateTag: null,
    receiptRegionLabel: null,
    sourceFileName: null,
    paymentMethod: r.paymentMethod,
    subtotalDollars: centsToInput(r.subtotalCents),
    taxDollars: centsToInput(r.taxCents),
    deliveryFeeDollars: centsToInput(r.deliveryFeeCents),
    serviceFeeDollars: centsToInput(r.serviceFeeCents),
    tipDollars: centsToInput(r.tipCents),
    discountDollars: centsToInput(r.discountCents),
    totalDollars: centsToInput(r.totalCents),
    notes: r.notes,
    isTravel: r.isTravel,
    imageFilename: r.imageFilename,
    imageMime: r.imageMime,
    extractionSource: r.extractionSource === "manual" ? "manual" : "gemini",
    confidence: r.extractionConfidence,
    warnings: [],
    items: r.items.map((it) => ({
      clientId: makeClientId("item"),
      rawName: it.rawName,
      name: it.name,
      category: it.category,
      quantity: String(it.quantity),
      unit: it.unit || "ea",
      unitPriceDollars: centsToInput(it.unitPriceCents),
      totalPriceDollars: centsToInput(it.totalPriceCents),
      isOrganic: it.isOrganic,
    })),
  };
}

function createBlankManualDraft(todayDate: string): StagingReceiptDraft {
  return {
    draftId: makeClientId("draft"),
    channel: "grocery",
    storeName: "",
    storeLocation: "",
    purchaseDate: todayDate,
    dateSource: null,
    exifDateTag: null,
    receiptRegionLabel: null,
    sourceFileName: null,
    paymentMethod: "",
    subtotalDollars: "0.00",
    taxDollars: "0.00",
    deliveryFeeDollars: "0.00",
    serviceFeeDollars: "0.00",
    tipDollars: "0.00",
    discountDollars: "0.00",
    totalDollars: "0.00",
    notes: "",
    isTravel: false,
    imageFilename: null,
    imageMime: null,
    extractionSource: "manual",
    confidence: null,
    warnings: [],
    items: [
      {
        clientId: makeClientId("item"),
        rawName: "",
        name: "",
        category: "produce",
        quantity: "1",
        unit: "ea",
        unitPriceDollars: "0.00",
        totalPriceDollars: "0.00",
        isOrganic: false,
      },
    ],
  };
}

function buildSavePayload(draft: StagingReceiptDraft) {
  return {
    channel: draft.channel,
    storeName: draft.storeName.trim(),
    storeLocation: draft.storeLocation.trim(),
    purchaseDate: draft.purchaseDate,
    currency: "USD",
    paymentMethod: draft.paymentMethod.trim(),
    subtotalCents: inputToCents(draft.subtotalDollars),
    taxCents: inputToCents(draft.taxDollars),
    deliveryFeeCents: inputToCents(draft.deliveryFeeDollars),
    serviceFeeCents: inputToCents(draft.serviceFeeDollars),
    tipCents: inputToCents(draft.tipDollars),
    discountCents: inputToCents(draft.discountDollars),
    totalCents: inputToCents(draft.totalDollars),
    notes: draft.notes.trim(),
    isTravel: draft.isTravel,
    imageFilename: draft.imageFilename,
    imageMime: draft.imageMime,
    extractionSource: draft.extractionSource,
    extractionConfidence: draft.confidence,
    items: draft.items
      .filter((row) => row.name.trim() || row.rawName.trim())
      .map((row) => ({
        rawName: (row.rawName || row.name).trim(),
        name: (row.name || row.rawName).trim(),
        category: row.category,
        quantity: Number(row.quantity) > 0 ? Number(row.quantity) : 1,
        unit: row.unit.trim() || "ea",
        unitPriceCents: inputToCents(row.unitPriceDollars),
        totalPriceCents: inputToCents(row.totalPriceDollars),
        isOrganic: row.isOrganic,
      })),
  };
}

function isDraftValid(draft: StagingReceiptDraft): boolean {
  return (
    Boolean(draft.storeName.trim()) &&
    /^\d{4}-\d{2}-\d{2}$/.test(draft.purchaseDate) &&
    inputToCents(draft.totalDollars) > 0
  );
}

export function ReceiptUploadConsole({
  todayDate,
  geminiConfigured,
  editingReceipt,
  onClearEditing,
  onReceiptsCommitted,
}: ReceiptUploadConsoleProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const addMoreInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [inputMode, setInputMode] = useState<"file" | "text">("file");
  const [pastedText, setPastedText] = useState<string>("");
  const [isExtracting, setIsExtracting] = useState<boolean>(false);
  const [extractProgress, setExtractProgress] = useState<{
    completedFiles: number;
    totalFiles: number;
    receiptsDetected: number;
  } | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drafts, setDrafts] = useState<StagingReceiptDraft[]>(() =>
    editingReceipt ? [draftFromExistingReceipt(editingReceipt)] : []
  );
  const [activeDraftId, setActiveDraftId] = useState<string | null>(() =>
    editingReceipt ? `edit-${editingReceipt.id}` : null
  );

  const activeDraft =
    drafts.find((d) => d.draftId === activeDraftId) ?? drafts[0] ?? null;

  const updateActiveDraft = (
    updater: (draft: StagingReceiptDraft) => StagingReceiptDraft
  ) => {
    if (!activeDraft) return;
    const targetId = activeDraft.draftId;
    setDrafts((prev) =>
      prev.map((d) => (d.draftId === targetId ? updater(d) : d))
    );
  };

  const resetStaging = () => {
    setDrafts([]);
    setActiveDraftId(null);
    setErrorMsg(null);
    setExtractProgress(null);
    onClearEditing();
  };

  const startManualBlank = () => {
    onClearEditing();
    const blank = createBlankManualDraft(todayDate);
    setDrafts((prev) => [...prev, blank]);
    setActiveDraftId(blank.draftId);
    setErrorMsg(null);
  };

  const handleExtractFiles = async (fileList: FileList | File[], append = false) => {
    const files = Array.from(fileList).filter((f) => f.size > 0);
    if (files.length === 0) return;

    setIsExtracting(true);
    setErrorMsg(null);
    setExtractProgress({
      completedFiles: 0,
      totalFiles: files.length,
      receiptsDetected: 0,
    });

    const resultsByIdx: Array<StagingReceiptDraft[]> = new Array(files.length);
    const errors: string[] = [];
    let completed = 0;
    let detected = 0;
    let cursor = 0;
    const concurrency = Math.min(3, files.length);

    const worker = async () => {
      while (cursor < files.length) {
        const idx = cursor++;
        const file = files[idx];
        try {
          const formData = new FormData();
          formData.append("file", file);
          const res = await fetch("/api/groceries/extract", {
            method: "POST",
            body: formData,
          });
          const data = await res.json();
          if (!res.ok) {
            errors.push(`${file.name}: ${data.error || "Extraction failed."}`);
            resultsByIdx[idx] = [];
          } else {
            const rawDrafts: ExtractedReceiptDraft[] = Array.isArray(data.drafts)
              ? data.drafts
              : data.draft
                ? [data.draft]
                : [];
            const mapped = rawDrafts.map(draftFromExtracted);
            resultsByIdx[idx] = mapped;
            detected += mapped.length;
          }
        } catch {
          errors.push(`${file.name}: Network error during upload.`);
          resultsByIdx[idx] = [];
        } finally {
          completed += 1;
          setExtractProgress({
            completedFiles: completed,
            totalFiles: files.length,
            receiptsDetected: detected,
          });
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      const newDrafts = resultsByIdx.flat();

      if (errors.length > 0) {
        setErrorMsg(errors.join(" | "));
      }

      if (newDrafts.length > 0) {
        if (append) {
          setDrafts((prev) => [...prev, ...newDrafts]);
          setActiveDraftId(newDrafts[0].draftId);
        } else {
          onClearEditing();
          setDrafts(newDrafts);
          setActiveDraftId(newDrafts[0].draftId);
        }
      }
    } finally {
      setIsExtracting(false);
      setExtractProgress(null);
    }
  };

  const handleExtractText = async () => {
    if (!pastedText.trim()) {
      setErrorMsg("Paste one or more receipts before running extraction.");
      return;
    }
    setIsExtracting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/groceries/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ receiptText: pastedText }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to parse receipt text.");
        return;
      }
      const rawDrafts: ExtractedReceiptDraft[] = Array.isArray(data.drafts)
        ? data.drafts
        : data.draft
          ? [data.draft]
          : [];
      if (rawDrafts.length === 0) {
        setErrorMsg("No receipts detected in pasted text.");
        return;
      }
      const mapped = rawDrafts.map(draftFromExtracted);
      onClearEditing();
      setDrafts(mapped);
      setActiveDraftId(mapped[0].draftId);
    } catch {
      setErrorMsg("Network error extracting receipt text.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleExtractFiles(e.dataTransfer.files, drafts.length > 0 && !editingReceipt);
    }
  };

  const handleItemChange = (
    clientId: string,
    field: keyof EditableItemRow,
    value: string | boolean
  ) => {
    updateActiveDraft((draft) => ({
      ...draft,
      items: draft.items.map((row) => {
        if (row.clientId !== clientId) return row;
        const next = { ...row, [field]: value };
        if (field === "quantity" || field === "unitPriceDollars") {
          const qty = Number(next.quantity);
          const unitPrice = Number(next.unitPriceDollars);
          if (
            Number.isFinite(qty) &&
            qty > 0 &&
            Number.isFinite(unitPrice) &&
            unitPrice >= 0
          ) {
            next.totalPriceDollars = (qty * unitPrice).toFixed(2);
          }
        }
        return next;
      }),
    }));
  };

  const handleAddItem = () => {
    updateActiveDraft((draft) => ({
      ...draft,
      items: [
        ...draft.items,
        {
          clientId: makeClientId("item"),
          rawName: "",
          name: "",
          category: "produce",
          quantity: "1",
          unit: "ea",
          unitPriceDollars: "0.00",
          totalPriceDollars: "0.00",
          isOrganic: false,
        },
      ],
    }));
  };

  const handleRemoveItem = (clientId: string) => {
    updateActiveDraft((draft) => ({
      ...draft,
      items: draft.items.filter((r) => r.clientId !== clientId),
    }));
  };

  const handleRecalcTotals = () => {
    updateActiveDraft((draft) => {
      const subCents = draft.items.reduce(
        (sum, row) => sum + inputToCents(row.totalPriceDollars),
        0
      );
      const taxCents = inputToCents(draft.taxDollars);
      const discCents = inputToCents(draft.discountDollars);
      const totalCents = Math.max(0, subCents + taxCents - discCents);
      return {
        ...draft,
        subtotalDollars: centsToInput(subCents),
        totalDollars: centsToInput(totalCents),
      };
    });
  };

  const handleRemoveDraftFromQueue = (draftId: string) => {
    setDrafts((prev) => {
      const next = prev.filter((d) => d.draftId !== draftId);
      if (activeDraftId === draftId) {
        setActiveDraftId(next[0]?.draftId ?? null);
      }
      return next;
    });
  };

  const handleCommitSingle = async () => {
    if (!activeDraft) return;
    if (!activeDraft.storeName.trim()) {
      setErrorMsg("Store name is required.");
      return;
    }
    if (inputToCents(activeDraft.totalDollars) <= 0) {
      setErrorMsg("Receipt total must be greater than $0.00.");
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const payload = buildSavePayload(activeDraft);
      const url = editingReceipt
        ? `/api/groceries/receipts/${editingReceipt.id}`
        : "/api/groceries/receipts";
      const method = editingReceipt ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to save receipt.");
        return;
      }

      const remaining = drafts.filter((d) => d.draftId !== activeDraft.draftId);
      if (remaining.length > 0 && !editingReceipt) {
        setDrafts(remaining);
        setActiveDraftId(remaining[0].draftId);
        setErrorMsg(null);
        onReceiptsCommitted(
          [data.receipt as GroceryReceipt],
          data.overview as GroceryAnalyticsOverview,
          { stayInUpload: true }
        );
        return;
      }

      resetStaging();
      setPastedText("");
      onReceiptsCommitted(
        [data.receipt as GroceryReceipt],
        data.overview as GroceryAnalyticsOverview
      );
    } catch {
      setErrorMsg("Network error saving receipt to database.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCommitAll = async () => {
    if (drafts.length === 0) return;

    const invalidIdx = drafts.findIndex((d) => !isDraftValid(d));
    if (invalidIdx !== -1) {
      const bad = drafts[invalidIdx];
      setActiveDraftId(bad.draftId);
      setErrorMsg(
        `Receipt #${invalidIdx + 1} (${bad.storeName || "Unnamed"}) needs a valid store name, date, and total > $0.00 before committing.`
      );
      return;
    }

    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/groceries/receipts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          receipts: drafts.map(buildSavePayload),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to commit receipt batch.");
        return;
      }

      resetStaging();
      setPastedText("");
      const createdList = Array.isArray(data.receipts)
        ? (data.receipts as GroceryReceipt[])
        : data.receipt
          ? [data.receipt as GroceryReceipt]
          : [];
      onReceiptsCommitted(
        createdList,
        data.overview as GroceryAnalyticsOverview
      );
    } catch {
      setErrorMsg("Network error committing receipt batch to database.");
    } finally {
      setIsSaving(false);
    }
  };

  const itemsSumCents = activeDraft
    ? activeDraft.items.reduce(
        (sum, r) => sum + inputToCents(r.totalPriceDollars),
        0
      )
    : 0;
  const batchTotalCents = drafts.reduce(
    (sum, d) => sum + inputToCents(d.totalDollars),
    0
  );
  const previewUrl = activeDraft?.imageFilename
    ? `/api/groceries/uploads?file=${encodeURIComponent(activeDraft.imageFilename)}`
    : null;

  return (
    <div className="flex flex-col gap-4">
      {errorMsg && (
        <div className="flex items-center justify-between border border-[#ed6748]/70 bg-[#ed6748]/14 px-4 py-2.5 font-mono text-xs text-[#ff9d86]">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="ml-4 text-[10px] underline"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Stage 1: Upload / Paste / Manual Entry */}
      {drafts.length === 0 && (
        <section className="fui-zone p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3cc9e8]/16 pb-3">
            <div>
              <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.2em] text-[#5e747c]">
                <span className="h-1.5 w-1.5 bg-[#3cc9e8]" />
                <span>OPTICAL INGESTION // BATCH & MULTI-RECEIPT SCANNER</span>
              </div>
              <h2 className="mt-1 font-sans text-xl font-medium tracking-[0.06em] text-[#e4f6fa]">
                UPLOAD GROCERY RECEIPTS
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setInputMode("file")}
                className={`border px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] ${
                  inputMode === "file"
                    ? "border-[#3cc9e8] bg-[#3cc9e8]/15 text-[#ddf4f9]"
                    : "border-[#3cc9e8]/20 text-[#6d848c]"
                }`}
              >
                IMAGE / PDF UPLOAD
              </button>
              <button
                type="button"
                onClick={() => setInputMode("text")}
                className={`border px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] ${
                  inputMode === "text"
                    ? "border-[#3cc9e8] bg-[#3cc9e8]/15 text-[#ddf4f9]"
                    : "border-[#3cc9e8]/20 text-[#6d848c]"
                }`}
              >
                PASTE RECEIPT TEXT
              </button>
              <button
                type="button"
                onClick={startManualBlank}
                className="border border-[#ed6748]/50 bg-[#ed6748]/10 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#ffb19d] hover:bg-[#ed6748] hover:text-[#05080a]"
              >
                + MANUAL TRIP ENTRY
              </button>
            </div>
          </div>

          {isExtracting ? (
            <div className="fui-osc-grid relative mt-5 flex flex-col items-center justify-center overflow-hidden border border-[#3cc9e8]/45 py-16 text-center">
              <div className="cyber-scan-beam pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-transparent via-[#3cc9e8]/25 to-transparent" />
              <div className="chroma-teal font-mono text-xs tracking-[0.22em]">
                {extractProgress && extractProgress.totalFiles > 1
                  ? `OPTICAL BATCH SCAN · ${extractProgress.completedFiles}/${extractProgress.totalFiles} FILES (${extractProgress.receiptsDetected} RECEIPTS DETECTED)...`
                  : "OPTICAL EXTRACTION ACTIVE..."}
              </div>
              <p className="mt-2 font-mono text-[11px] text-[#789198]">
                {geminiConfigured
                  ? "Detecting individual receipts, reading EXIF fallbacks, and normalizing line items via Gemini Vision"
                  : "Running local receipt parser..."}
              </p>
            </div>
          ) : inputMode === "file" ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`fui-osc-grid mt-5 flex cursor-pointer flex-col items-center justify-center border border-dashed p-10 text-center transition-colors sm:p-14 ${
                isDragging
                  ? "border-[#3cc9e8] bg-[#3cc9e8]/12"
                  : "border-[#3cc9e8]/40 hover:border-[#3cc9e8]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    void handleExtractFiles(e.target.files, false);
                  }
                  e.target.value = "";
                }}
              />
              <div className="flex h-14 w-14 items-center justify-center border border-[#3cc9e8]/55 bg-[#09131a] font-mono text-xl text-[#4bd0ec]">
                +
              </div>
              <div className="mt-4 font-sans text-lg font-medium tracking-[0.06em] text-[#e4f6fa]">
                DROP ONE OR MULTIPLE RECEIPT PHOTOS / PDFS HERE
              </div>
              <p className="mt-1 max-w-xl font-mono text-[11px] text-[#789198]">
                Upload multiple files at once or photos containing multiple
                receipts side-by-side — each individual receipt is extracted and
                registered as a separate purchase.
              </p>
              <p className="mt-1 font-mono text-[10px] text-[#5e747c]">
                JPG, PNG, WEBP, HEIC, or PDF up to 15 MB each ·{" "}
                {geminiConfigured
                  ? "Gemini Multimodal OCR + EXIF Date Fallback Ready"
                  : "Manual Review Mode"}
              </p>
              <span className="fui-chamfer mt-5 border border-[#3cc9e8] bg-[#3cc9e8]/15 px-5 py-2 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#ddf4f9]">
                SELECT RECEIPT FILES
              </span>
            </div>
          ) : (
            <div className="mt-5 flex flex-col gap-3">
              <textarea
                rows={10}
                value={pastedText}
                onChange={(e) => setPastedText(e.target.value)}
                placeholder={`Paste one or multiple digital receipts here (separate with --- if pasting several):\n\nTRADER JOE'S #142\n2026-12-28\nORG AVOCADOS 4CT    5.99\nPASTURE EGGS 12CT   7.49\nTOTAL              13.48\n---\nCOSTCO WHOLESALE #471\n2026-12-29\nWILD SALMON        36.99\nTOTAL              36.99`}
                className="w-full border border-[#3cc9e8]/30 bg-[#06090c] p-3 font-mono text-xs text-[#ddf4f9] placeholder:text-[#4c6168] focus:border-[#3cc9e8] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleExtractText()}
                  className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/15 px-5 py-2 font-mono text-[10px] font-semibold tracking-[0.18em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                >
                  EXTRACT RECEIPTS →
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Stage 2: Batch Queue Strip + Review & Commit */}
      {activeDraft && (
        <div className="flex flex-col gap-4">
          {/* Batch Queue Selector Bar (shown whenever multiple receipts or non-edit mode) */}
          {!editingReceipt && (
            <section className="fui-zone p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
                  <span className="flex items-center gap-1.5 text-[#ddf4f9]">
                    <span className="h-2 w-2 bg-[#3cc9e8]" />
                    BATCH QUEUE:{" "}
                    <span className="chroma-teal">
                      {drafts.length}{" "}
                      {drafts.length === 1 ? "PURCHASE" : "SEPARATE PURCHASES"}
                    </span>
                  </span>
                  <span className="text-[#3cc9e8]/30">|</span>
                  <span className="text-[#789198]">
                    COMBINED TOTAL:{" "}
                    <span className="text-[#e4f6fa]">
                      {formatDollars(batchTotalCents)}
                    </span>
                  </span>
                  {isExtracting && extractProgress && (
                    <span className="text-[#4bd0ec]">
                      · SCANNING {extractProgress.completedFiles}/
                      {extractProgress.totalFiles} FILES...
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={addMoreInputRef}
                    type="file"
                    multiple
                    accept="image/*,application/pdf"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        void handleExtractFiles(e.target.files, true);
                      }
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    disabled={isExtracting || isSaving}
                    onClick={() => addMoreInputRef.current?.click()}
                    className="border border-[#3cc9e8]/45 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
                  >
                    {isExtracting ? "SCANNING..." : "+ ADD MORE FILES"}
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={startManualBlank}
                    className="border border-[#3cc9e8]/30 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#8ba5ad] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                  >
                    + BLANK RECEIPT
                  </button>
                  {drafts.length > 1 && (
                    <button
                      type="button"
                      disabled={isSaving || isExtracting}
                      onClick={() => void handleCommitAll()}
                      className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/22 px-4 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#e4f6fa] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
                    >
                      {isSaving
                        ? "COMMITTING BATCH..."
                        : `COMMIT ALL (${drafts.length} PURCHASES) →`}
                    </button>
                  )}
                </div>
              </div>

              {drafts.length > 1 && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-[#3cc9e8]/14 pt-3">
                  {drafts.map((d, idx) => {
                    const isSelected = d.draftId === activeDraft.draftId;
                    const valid = isDraftValid(d);
                    return (
                      <div
                        key={d.draftId}
                        className={`flex items-center border transition-colors ${
                          isSelected
                            ? "border-[#3cc9e8] bg-[#3cc9e8]/16 text-[#e4f6fa]"
                            : "border-[#3cc9e8]/22 bg-[#060a0e] text-[#8ba5ad] hover:border-[#3cc9e8]/55"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveDraftId(d.draftId)}
                          className="flex items-center gap-2 px-2.5 py-1.5 text-left font-mono text-[10px]"
                        >
                          <span
                            className={`h-1.5 w-1.5 ${
                              valid ? "bg-[#3cc9e8]" : "bg-[#ed6748]"
                            }`}
                          />
                          <span className="text-[#5e747c]">#{idx + 1}</span>
                          <span className="max-w-[130px] truncate font-sans text-xs font-medium text-[#e4f6fa]">
                            {d.storeName || "Unnamed Store"}
                          </span>
                          <span className="text-[#4bd0ec]">
                            {formatDollars(inputToCents(d.totalDollars))}
                          </span>
                          {d.receiptRegionLabel && (
                            <span className="border border-[#3cc9e8]/30 px-1 py-0.5 text-[8px] text-[#9ec7d1]">
                              {d.receiptRegionLabel}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftFromQueue(d.draftId)}
                          className="border-l border-[#3cc9e8]/16 px-2 py-1.5 font-mono text-[9px] text-[#ed6748]/75 hover:bg-[#ed6748]/15 hover:text-[#ed6748]"
                          title="Remove this receipt from batch"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Active Receipt Editor */}
          <section className="fui-zone p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#3cc9e8]/18 pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2 font-mono text-[9px] tracking-[0.2em] text-[#5e747c]">
                  <span className="h-1.5 w-1.5 bg-[#3cc9e8]" />
                  <span>
                    {editingReceipt
                      ? `EDITING RECEIPT #${editingReceipt.id}`
                      : drafts.length > 1
                        ? `REVIEWING RECEIPT ${
                            drafts.findIndex(
                              (d) => d.draftId === activeDraft.draftId
                            ) + 1
                          } OF ${drafts.length}`
                        : "STAGING VERIFICATION // REVIEW BEFORE COMMIT"}
                  </span>
                  {activeDraft.sourceFileName && (
                    <span className="text-[#4bd0ec]">
                      · {activeDraft.sourceFileName}
                    </span>
                  )}
                  {activeDraft.receiptRegionLabel && (
                    <span className="border border-[#3cc9e8]/40 bg-[#3cc9e8]/12 px-1.5 py-0.5 text-[8px] text-[#ddf4f9]">
                      {activeDraft.receiptRegionLabel}
                    </span>
                  )}
                </div>
                <h2 className="mt-1 font-sans text-lg font-medium tracking-[0.06em] text-[#e4f6fa]">
                  {activeDraft.storeName || "NEW GROCERY TRIP"}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeDraft.confidence !== null && (
                  <span className="border border-[#3cc9e8]/55 bg-[#3cc9e8]/12 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#ddf4f9]">
                    OCR CONFIDENCE {Math.round(activeDraft.confidence * 100)}%
                  </span>
                )}
                <button
                  type="button"
                  onClick={resetStaging}
                  className="border border-[#ed6748]/45 px-3 py-1 font-mono text-[9px] tracking-[0.14em] text-[#ed6748] hover:bg-[#ed6748] hover:text-[#05080a]"
                >
                  {drafts.length > 1 ? "DISCARD BATCH" : "CANCEL"}
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleCommitSingle()}
                  className="fui-chamfer border border-[#3cc9e8] bg-[#3cc9e8]/16 px-4 py-1.5 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ddf4f9] hover:bg-[#3cc9e8] hover:text-[#05080a] disabled:opacity-50"
                >
                  {isSaving
                    ? "COMMITTING..."
                    : editingReceipt
                      ? "UPDATE RECEIPT"
                      : drafts.length > 1
                        ? "COMMIT THIS RECEIPT"
                        : "COMMIT TO DATABASE →"}
                </button>
              </div>
            </div>

            {activeDraft.warnings.length > 0 && (
              <div className="mt-3 border border-[#f59d62]/55 bg-[#f59d62]/10 px-3 py-2 font-mono text-[10px] text-[#ffd0a6]">
                {activeDraft.warnings.map((w, idx) => (
                  <div key={idx}>⚠ {w}</div>
                ))}
              </div>
            )}

            <div
              className={`mt-4 grid grid-cols-1 gap-5 ${
                previewUrl ? "xl:grid-cols-[310px_minmax(0,1fr)]" : ""
              }`}
            >
              {/* Optional Receipt Image / PDF Preview */}
              {previewUrl && (
                <div className="flex flex-col border border-[#3cc9e8]/20 bg-[#060a0e] p-3">
                  <div className="mb-2 flex items-center justify-between font-mono text-[9px] tracking-[0.16em] text-[#6d848c]">
                    <span>
                      SOURCE{" "}
                      {activeDraft.receiptRegionLabel
                        ? `(${activeDraft.receiptRegionLabel.toUpperCase()})`
                        : "RECEIPT"}
                    </span>
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[#4bd0ec] hover:underline"
                    >
                      OPEN FULL ↗
                    </a>
                  </div>
                  {activeDraft.imageMime === "application/pdf" ? (
                    <iframe
                      src={previewUrl}
                      title="Uploaded receipt PDF"
                      className="h-[440px] w-full border border-[#3cc9e8]/15 bg-black"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt="Uploaded grocery receipt"
                      className="max-h-[520px] w-full border border-[#3cc9e8]/15 object-contain bg-black"
                    />
                  )}
                </div>
              )}

              {/* Editable Metadata + Line Items */}
              <div className="flex flex-col gap-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
                    STORE NAME *
                    <input
                      type="text"
                      value={activeDraft.storeName}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          storeName: e.target.value,
                        }))
                      }
                      placeholder="Trader Joe's, Costco..."
                      className="border border-[#3cc9e8]/30 bg-[#06090c] px-2.5 py-1.5 font-sans text-sm text-[#e4f6fa] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
                    <span className="flex items-center justify-between gap-2">
                      <span>PURCHASE DATE *</span>
                      {activeDraft.dateSource === "exif" && (
                        <span className="border border-[#3cc9e8]/55 bg-[#3cc9e8]/12 px-1.5 py-0.5 text-[8px] text-[#4bd0ec]">
                          EXIF
                          {activeDraft.exifDateTag
                            ? ` · ${activeDraft.exifDateTag}`
                            : ""}
                        </span>
                      )}
                      {activeDraft.dateSource === "today_fallback" && (
                        <span className="border border-[#f59d62]/55 bg-[#f59d62]/12 px-1.5 py-0.5 text-[8px] text-[#ffd0a6]">
                          DEFAULT TODAY
                        </span>
                      )}
                    </span>
                    <input
                      type="date"
                      value={activeDraft.purchaseDate}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          purchaseDate: e.target.value,
                        }))
                      }
                      className="border border-[#3cc9e8]/30 bg-[#06090c] px-2.5 py-1.5 font-mono text-xs text-[#e4f6fa] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
                    STORE BRANCH / LOCATION
                    <input
                      type="text"
                      value={activeDraft.storeLocation}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          storeLocation: e.target.value,
                        }))
                      }
                      placeholder="Optional branch"
                      className="border border-[#3cc9e8]/30 bg-[#06090c] px-2.5 py-1.5 font-mono text-xs text-[#e4f6fa] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
                    PAYMENT METHOD
                    <input
                      type="text"
                      value={activeDraft.paymentMethod}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          paymentMethod: e.target.value,
                        }))
                      }
                      placeholder="Visa ••4821"
                      className="border border-[#3cc9e8]/30 bg-[#06090c] px-2.5 py-1.5 font-mono text-xs text-[#e4f6fa] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>
                </div>

                {/* Totals Grid */}
                <div className="grid grid-cols-2 gap-3 border border-[#3cc9e8]/16 bg-[#070b0f]/90 p-3 sm:grid-cols-5">
                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
                    SUBTOTAL ($)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={activeDraft.subtotalDollars}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          subtotalDollars: e.target.value,
                        }))
                      }
                      className="border border-[#3cc9e8]/25 bg-[#05080a] px-2 py-1 font-mono text-xs text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
                    TAX ($)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={activeDraft.taxDollars}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          taxDollars: e.target.value,
                        }))
                      }
                      className="border border-[#3cc9e8]/25 bg-[#05080a] px-2 py-1 font-mono text-xs text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#4bd0ec]">
                    DISCOUNTS ($)
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={activeDraft.discountDollars}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          discountDollars: e.target.value,
                        }))
                      }
                      className="border border-[#3cc9e8]/35 bg-[#05080a] px-2 py-1 font-mono text-xs text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>

                  <label className="flex flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#ed6748]">
                    RECEIPT TOTAL ($) *
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={activeDraft.totalDollars}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          totalDollars: e.target.value,
                        }))
                      }
                      className="border border-[#ed6748]/55 bg-[#05080a] px-2 py-1 font-mono text-sm font-semibold text-[#ffd6cb] focus:border-[#ed6748] focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-col justify-end">
                    <button
                      type="button"
                      onClick={handleRecalcTotals}
                      className="border border-[#3cc9e8]/45 bg-[#3cc9e8]/10 px-2.5 py-1.5 font-mono text-[9px] tracking-[0.12em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                    >
                      RECALC FROM ITEMS
                    </button>
                  </div>
                </div>

                {/* Line Items Table */}
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="font-mono text-[10px] tracking-[0.14em] text-[#8ba5ad]">
                      EXTRACTED LINE ITEMS ({activeDraft.items.length}) · SUM{" "}
                      <span className="text-[#ddf4f9]">
                        {formatDollars(itemsSumCents)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="border border-[#3cc9e8]/45 px-2.5 py-1 font-mono text-[9px] tracking-[0.14em] text-[#4bd0ec] hover:bg-[#3cc9e8] hover:text-[#05080a]"
                    >
                      + ADD LINE ITEM
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-[#3cc9e8]/16">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#3cc9e8]/22 bg-[#091016] font-mono text-[8px] tracking-[0.16em] text-[#627a82]">
                          <th className="p-2">ITEM NAME</th>
                          <th className="p-2">CATEGORY</th>
                          <th className="p-2 w-16">QTY</th>
                          <th className="p-2 w-16">UNIT</th>
                          <th className="p-2 w-24">UNIT $</th>
                          <th className="p-2 w-24">TOTAL $</th>
                          <th className="p-2 w-14 text-center">ORG</th>
                          <th className="p-2 w-10"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#3cc9e8]/10 bg-[#06090c]">
                        {activeDraft.items.map((row) => (
                          <tr key={row.clientId}>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={row.name}
                                onChange={(e) =>
                                  handleItemChange(
                                    row.clientId,
                                    "name",
                                    e.target.value
                                  )
                                }
                                placeholder="Product name"
                                className="w-full min-w-[160px] border border-transparent bg-transparent px-1.5 py-1 font-sans text-xs text-[#e4f6fa] focus:border-[#3cc9e8]/50 focus:bg-[#091117] focus:outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <select
                                value={row.category}
                                onChange={(e) =>
                                  handleItemChange(
                                    row.clientId,
                                    "category",
                                    e.target.value as GroceryCategory
                                  )
                                }
                                className="border border-[#3cc9e8]/22 bg-[#091117] px-1.5 py-1 font-mono text-[10px] text-[#c8dce2] focus:border-[#3cc9e8] focus:outline-none"
                              >
                                {GROCERY_CATEGORIES.map((cat) => (
                                  <option key={cat} value={cat}>
                                    {CATEGORY_META[cat].label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={row.quantity}
                                onChange={(e) =>
                                  handleItemChange(
                                    row.clientId,
                                    "quantity",
                                    e.target.value
                                  )
                                }
                                className="w-16 border border-[#3cc9e8]/18 bg-[#091117] px-1.5 py-1 font-mono text-[11px] text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="text"
                                value={row.unit}
                                onChange={(e) =>
                                  handleItemChange(
                                    row.clientId,
                                    "unit",
                                    e.target.value
                                  )
                                }
                                className="w-14 border border-[#3cc9e8]/18 bg-[#091117] px-1.5 py-1 font-mono text-[11px] text-[#8ba5ad] focus:border-[#3cc9e8] focus:outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={row.unitPriceDollars}
                                onChange={(e) =>
                                  handleItemChange(
                                    row.clientId,
                                    "unitPriceDollars",
                                    e.target.value
                                  )
                                }
                                className="w-20 border border-[#3cc9e8]/18 bg-[#091117] px-1.5 py-1 font-mono text-[11px] text-[#c8dce2] focus:border-[#3cc9e8] focus:outline-none"
                              />
                            </td>
                            <td className="p-1.5">
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                value={row.totalPriceDollars}
                                onChange={(e) =>
                                  handleItemChange(
                                    row.clientId,
                                    "totalPriceDollars",
                                    e.target.value
                                  )
                                }
                                className="w-20 border border-[#3cc9e8]/28 bg-[#091117] px-1.5 py-1 font-mono text-[11px] font-semibold text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <input
                                type="checkbox"
                                checked={row.isOrganic}
                                onChange={(e) =>
                                  handleItemChange(
                                    row.clientId,
                                    "isOrganic",
                                    e.target.checked
                                  )
                                }
                                className="accent-[#3cc9e8]"
                                aria-label="Organic item"
                              />
                            </td>
                            <td className="p-1.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(row.clientId)}
                                className="font-mono text-[10px] text-[#ed6748]/80 hover:text-[#ed6748]"
                                title="Remove item"
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Notes & Travel Exclusion Toggle */}
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                  <label className="flex flex-1 flex-col gap-1 font-mono text-[9px] tracking-[0.14em] text-[#6d848c]">
                    TRIP NOTES
                    <input
                      type="text"
                      value={activeDraft.notes}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          notes: e.target.value,
                        }))
                      }
                      placeholder="Optional trip context (e.g. hosting dinner, bulk stock-up)..."
                      className="border border-[#3cc9e8]/25 bg-[#06090c] px-2.5 py-1.5 font-sans text-xs text-[#ddf4f9] focus:border-[#3cc9e8] focus:outline-none"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 border border-[#3cc9e8]/25 bg-[#06090c] px-3 py-1.5 font-mono text-[10px] text-[#ddf4f9]">
                    <input
                      type="checkbox"
                      checked={activeDraft.isTravel}
                      onChange={(e) =>
                        updateActiveDraft((d) => ({
                          ...d,
                          isTravel: e.target.checked,
                        }))
                      }
                      className="accent-[#3cc9e8]"
                    />
                    <span>TRAVEL PURCHASE (EXCLUDE FROM BUDGET)</span>
                  </label>
                </div>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
