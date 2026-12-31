import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getZonedToday } from "./analytics";
import {
  canonicalizeStoreName,
  DEFAULT_GROCERY_TIMEZONE,
  getGrocerySetting,
  getReceiptsUploadDir,
  sanitizeCategory,
} from "./db";
import { extractExifDateFromBuffer, type ExtractedExifDate } from "./exif";
import {
  GROCERY_CATEGORIES,
  type ExtractedReceiptDraft,
  type ReceiptItemInput,
} from "./types";

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/heic": ".heic",
  "image/heif": ".heif",
  "application/pdf": ".pdf",
};

export const MAX_RECEIPT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

export function isAllowedReceiptMime(mime: string): boolean {
  return Boolean(ALLOWED_MIME_TO_EXT[mime.toLowerCase()]);
}

export function saveReceiptBinary(
  buffer: Buffer,
  mimeType: string
): { filename: string; mimeType: string } {
  const normalizedMime = mimeType.toLowerCase();
  const ext = ALLOWED_MIME_TO_EXT[normalizedMime];
  if (!ext) {
    throw new Error(
      `Unsupported receipt file type "${mimeType}". Please upload JPG, PNG, WEBP, HEIC, or PDF.`
    );
  }
  if (buffer.byteLength > MAX_RECEIPT_FILE_BYTES) {
    throw new Error("Receipt file exceeds the 15 MB upload limit.");
  }

  const uploadDir = getReceiptsUploadDir();
  fs.mkdirSync(uploadDir, { recursive: true });
  const filename = `rcpt-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
  fs.writeFileSync(path.join(uploadDir, filename), buffer);
  return { filename, mimeType: normalizedMime };
}

interface GeminiExtractedReceipt {
  receiptRegionLabel?: string;
  storeName: string;
  storeLocation?: string;
  purchaseDate?: string;
  currency?: string;
  paymentMethod?: string;
  subtotal?: number;
  tax?: number;
  discount?: number;
  total?: number;
  confidence?: number;
  warnings?: string[];
  items?: Array<{
    rawName: string;
    name: string;
    category: string;
    quantity?: number;
    unit?: string;
    unitPrice?: number;
    totalPrice?: number;
    discount?: number;
    isOrganic?: boolean;
  }>;
}

interface GeminiMultiReceiptResponse {
  receipts?: GeminiExtractedReceipt[];
}

function dollarsToCents(val: number | undefined): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.round(val * 100));
}

function parseExtractedDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    const check = new Date(Date.UTC(y, m - 1, d));
    if (
      y >= 2000 &&
      y <= 2100 &&
      check.getUTCFullYear() === y &&
      check.getUTCMonth() === m - 1 &&
      check.getUTCDate() === d
    ) {
      return trimmed;
    }
    return null;
  }
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) {
    const d = new Date(parsed);
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    if (y >= 2000 && y <= 2100) {
      return `${y}-${m}-${day}`;
    }
  }
  return null;
}

function resolvePurchaseDate(params: {
  ocrDateRaw?: string;
  exifDate: ExtractedExifDate | null;
  todayDate: string;
}): {
  purchaseDate: string;
  dateSource: "ocr" | "exif" | "today_fallback";
  exifDateTag: string | null;
  dateWarning: string | null;
} {
  const fromOcr = parseExtractedDate(params.ocrDateRaw);
  if (fromOcr) {
    return {
      purchaseDate: fromOcr,
      dateSource: "ocr",
      exifDateTag: null,
      dateWarning: null,
    };
  }
  if (params.exifDate) {
    return {
      purchaseDate: params.exifDate.date,
      dateSource: "exif",
      exifDateTag: params.exifDate.tag,
      dateWarning: `No purchase date detected via OCR — populated ${params.exifDate.date} from image EXIF (${params.exifDate.tag}). Please verify.`,
    };
  }
  return {
    purchaseDate: params.todayDate,
    dateSource: "today_fallback",
    exifDateTag: null,
    dateWarning: `No purchase date found via OCR or image EXIF — defaulted to today (${params.todayDate}). Please verify.`,
  };
}

/**
 * Lightweight local parser for pasted plain-text receipts when Gemini is unavailable.
 * Supports multiple receipts separated by `---` or `===` dividers.
 */
function heuristicParseReceiptTexts(
  receiptText: string,
  fallbackDate: string,
  exifDate: ExtractedExifDate | null,
  imageFilename: string | null,
  imageMime: string | null,
  sourceFileName: string | null,
  warning: string
): ExtractedReceiptDraft[] {
  const blocks = receiptText
    .split(/\n\s*(?:---+|\={3,})\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks = blocks.length > 0 ? blocks : [receiptText];

  return chunks.map((chunk, chunkIdx) => {
    const lines = chunk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const rawStore =
      lines.find(
        (l) =>
          l.length >= 3 &&
          !/^\d/.test(l) &&
          !/^(subtotal|total|tax|date|receipt)/i.test(l)
      ) || "Grocery Store";
    const storeName = canonicalizeStoreName(rawStore) || "Grocery Store";

    const dateMatch = chunk.match(
      /\b(20\d{2}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[/-]\d{1,2}[/-](?:20)?\d{2})\b/
    );
    const resolvedDate = resolvePurchaseDate({
      ocrDateRaw: dateMatch?.[1],
      exifDate,
      todayDate: fallbackDate,
    });

    let subtotalCents = 0;
    let taxCents = 0;
    let discountCents = 0;
    let totalCents = 0;
    const items: ReceiptItemInput[] = [];

    for (const line of lines) {
      const priceMatch = line.match(/(-?\$?\d+\.\d{2})\s*[A-Z]?$/);
      if (!priceMatch) continue;
      const rawAmount = Number(priceMatch[1].replace("$", ""));
      if (!Number.isFinite(rawAmount)) continue;
      const label = line.slice(0, priceMatch.index).trim();
      const absCents = Math.round(Math.abs(rawAmount) * 100);

      if (/^sub\s*total/i.test(label)) {
        subtotalCents = absCents;
        continue;
      }
      if (/^tax|sales tax/i.test(label)) {
        taxCents += absCents;
        continue;
      }
      if (/^(?:grand\s*)?total\b/i.test(label)) {
        totalCents = absCents;
        continue;
      }
      if (rawAmount < 0 || /discount|savings|coupon|off\b/i.test(label)) {
        discountCents += absCents;
        continue;
      }
      if (
        !label ||
        /visa|mastercard|amex|debit|credit|change|tender|cash/i.test(label)
      ) {
        continue;
      }

      const lower = label.toLowerCase();
      items.push({
        rawName: label,
        name: label,
        category: sanitizeCategory(label),
        quantity: 1,
        unit: "ea",
        unitPriceCents: absCents,
        totalPriceCents: absCents,
        discountCents: 0,
        isOrganic: /\borg(?:anic)?\b/i.test(lower),
      });
    }

    const itemsSum = items.reduce((s, i) => s + i.totalPriceCents, 0);
    if (subtotalCents === 0) subtotalCents = itemsSum;
    if (totalCents === 0) {
      totalCents = Math.max(0, subtotalCents + taxCents - discountCents);
    }

    const warnings = [warning];
    if (resolvedDate.dateWarning) warnings.push(resolvedDate.dateWarning);

    return {
      storeName,
      storeLocation: "",
      purchaseDate: resolvedDate.purchaseDate,
      dateSource: resolvedDate.dateSource,
      exifDateTag: resolvedDate.exifDateTag,
      receiptRegionLabel:
        chunks.length > 1 ? `Receipt ${chunkIdx + 1} of ${chunks.length}` : null,
      sourceFileName,
      currency: "USD",
      paymentMethod: "",
      subtotalCents,
      taxCents,
      discountCents,
      totalCents,
      notes: "",
      extractionSource: "manual",
      extractionConfidence: items.length > 0 ? 0.55 : 0.2,
      warnings,
      imageFilename,
      imageMime,
      items,
    };
  });
}

async function callGeminiExtraction(params: {
  apiKey: string;
  model: string;
  fileBuffer?: Buffer;
  fileMime?: string;
  receiptText?: string;
  todayDate: string;
}): Promise<GeminiExtractedReceipt[] | null> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    params.model
  )}:generateContent`;

  const systemInstruction = [
    "You are an expert grocery receipt OCR and line-item normalization engine.",
    "IMPORTANT — MULTI-RECEIPT SUPPORT: A single uploaded photo, PDF, or text paste may contain ONE receipt OR MULTIPLE separate physical receipts placed side-by-side, stacked, or across multiple pages.",
    "Carefully inspect the entire image/document/text and return EVERY distinct grocery receipt as its own separate object inside the 'receipts' array (ordered left-to-right, top-to-bottom, or page-by-page).",
    "Do NOT merge items from two separate receipts into one entry! Only merge lines that belong to the same single transaction/receipt.",
    "RULES FOR EACH RECEIPT:",
    "1. If there are multiple receipts in the same image/PDF, populate 'receiptRegionLabel' concisely (e.g., 'Left receipt', 'Middle receipt', 'Right receipt', 'Top receipt', 'Bottom receipt', 'Page 2'). If there is only 1 receipt, set receiptRegionLabel to \"\".",
    `2. Normalize each item's category strictly into one of: ${GROCERY_CATEGORIES.join(", ")}.`,
    "3. Expand cryptic receipt abbreviations into clean human-readable product names in 'name' (e.g., 'ORG AVO 4CT' -> 'Organic Avocados (4ct)', 'KS EVOO 2L' -> 'Kirkland Extra Virgin Olive Oil'), while preserving exact printed receipt text in 'rawName'.",
    "4. Set isOrganic = true whenever 'ORG', 'ORGANIC', or 'USDA ORGANIC' appears for that item.",
    "5. All monetary values (subtotal, tax, discount, total, unitPrice, totalPrice) must be positive decimal numbers in the receipt's currency (e.g. 12.49, NOT cents). Discounts must be reported as positive numbers (e.g. 2.50 for -$2.50 off).",
    "6. Do NOT include Subtotal, Tax, Total, Bag Fee discounts, or Payment Tender lines as items in the items array—put those in subtotal, tax, discount, total, and paymentMethod.",
    "7. Format purchaseDate strictly as YYYY-MM-DD. If a receipt shows month and day without a year, infer the year from the current date. If NO purchase date is printed or legible on that specific receipt, return an empty string \"\" for purchaseDate — do NOT guess or default to today's date.",
    "8. Provide a confidence score between 0.0 and 1.0 and list any unreadable or uncertain fields in warnings.",
  ].join("\n");

  const parts: Array<Record<string, unknown>> = [];
  if (params.fileBuffer && params.fileMime) {
    parts.push({
      inlineData: {
        mimeType: params.fileMime,
        data: params.fileBuffer.toString("base64"),
      },
    });
  }
  parts.push({
    text: params.receiptText?.trim()
      ? `Current date reference: ${params.todayDate}\nExtract EVERY individual grocery receipt (one or multiple) from this text as separate entries in 'receipts':\n\n${params.receiptText.trim()}`
      : `Current date reference: ${params.todayDate}\nInspect the entire uploaded image/document carefully. If it contains multiple grocery receipts (e.g., laid side by side or on multiple pages), extract EACH receipt separately into the 'receipts' array with its own store, date, totals, and line items.`,
  });

  const receiptObjectSchema = {
    type: "OBJECT",
    properties: {
      receiptRegionLabel: { type: "STRING" },
      storeName: { type: "STRING" },
      storeLocation: { type: "STRING" },
      purchaseDate: { type: "STRING" },
      currency: { type: "STRING" },
      paymentMethod: { type: "STRING" },
      subtotal: { type: "NUMBER" },
      tax: { type: "NUMBER" },
      discount: { type: "NUMBER" },
      total: { type: "NUMBER" },
      confidence: { type: "NUMBER" },
      warnings: {
        type: "ARRAY",
        items: { type: "STRING" },
      },
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            rawName: { type: "STRING" },
            name: { type: "STRING" },
            category: {
              type: "STRING",
              enum: GROCERY_CATEGORIES,
            },
            quantity: { type: "NUMBER" },
            unit: { type: "STRING" },
            unitPrice: { type: "NUMBER" },
            totalPrice: { type: "NUMBER" },
            discount: { type: "NUMBER" },
            isOrganic: { type: "BOOLEAN" },
          },
          required: ["rawName", "name", "category", "totalPrice"],
        },
      },
    },
    required: ["storeName", "total", "items"],
  };

  const responseSchema = {
    type: "OBJECT",
    properties: {
      receipts: {
        type: "ARRAY",
        minItems: 1,
        items: receiptObjectSchema,
      },
    },
    required: ["receipts"],
  };

  const generationConfig: Record<string, unknown> = {
    temperature: 0.1,
    responseMimeType: "application/json",
    responseSchema,
  };
  if (/gemini-3/i.test(params.model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 75_000);

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": params.apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts }],
        generationConfig,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.warn(
        `[groceries/extractor] Gemini HTTP ${res.status} (${params.model}): ${errBody.slice(0, 260)}`
      );
      return null;
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return null;

    const parsed = JSON.parse(rawText) as GeminiMultiReceiptResponse;
    if (!Array.isArray(parsed.receipts) || parsed.receipts.length === 0) {
      return null;
    }
    return parsed.receipts;
  } catch (err) {
    console.warn(
      `[groceries/extractor] Gemini call failed (${params.model}):`,
      err instanceof Error ? err.message : String(err)
    );
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function mapGeminiReceiptToDraft(params: {
  extracted: GeminiExtractedReceipt;
  index: number;
  totalDetected: number;
  exifDate: ExtractedExifDate | null;
  todayDate: string;
  savedImage: { filename: string; mimeType: string } | null;
  sourceFileName: string | null;
}): ExtractedReceiptDraft {
  const { extracted } = params;
  const items: ReceiptItemInput[] = Array.isArray(extracted.items)
    ? extracted.items
        .filter((it) => it && (it.name?.trim() || it.rawName?.trim()))
        .map((it) => {
          const quantity =
            typeof it.quantity === "number" &&
            Number.isFinite(it.quantity) &&
            it.quantity > 0
              ? Number(it.quantity.toFixed(3))
              : 1;
          const totalPriceCents = dollarsToCents(it.totalPrice);
          const unitPriceCents =
            typeof it.unitPrice === "number" &&
            Number.isFinite(it.unitPrice) &&
            it.unitPrice > 0
              ? dollarsToCents(it.unitPrice)
              : Math.round(totalPriceCents / quantity);
          return {
            rawName: (it.rawName || it.name).trim(),
            name: (it.name || it.rawName).trim(),
            category: sanitizeCategory(it.category),
            quantity,
            unit: (it.unit || "ea").trim().slice(0, 16) || "ea",
            unitPriceCents,
            totalPriceCents,
            discountCents: dollarsToCents(it.discount),
            isOrganic: Boolean(it.isOrganic),
          };
        })
    : [];

  const itemsSumCents = items.reduce((sum, i) => sum + i.totalPriceCents, 0);
  const subtotalCents =
    extracted.subtotal && extracted.subtotal > 0
      ? dollarsToCents(extracted.subtotal)
      : itemsSumCents;
  const taxCents = dollarsToCents(extracted.tax);
  const discountCents = dollarsToCents(extracted.discount);
  const totalCents =
    extracted.total && extracted.total > 0
      ? dollarsToCents(extracted.total)
      : Math.max(0, subtotalCents + taxCents - discountCents);

  const resolvedDate = resolvePurchaseDate({
    ocrDateRaw: extracted.purchaseDate,
    exifDate: params.exifDate,
    todayDate: params.todayDate,
  });
  const warnings = Array.isArray(extracted.warnings)
    ? extracted.warnings.filter(
        (w): w is string => typeof w === "string" && Boolean(w.trim())
      )
    : [];
  if (resolvedDate.dateWarning) {
    warnings.push(resolvedDate.dateWarning);
  }

  const rawRegion = (extracted.receiptRegionLabel ?? "").trim();
  const receiptRegionLabel =
    rawRegion ||
    (params.totalDetected > 1
      ? `Receipt ${params.index + 1} of ${params.totalDetected}`
      : null);

  return {
    storeName:
      canonicalizeStoreName(extracted.storeName || "") || "Unknown Store",
    storeLocation: (extracted.storeLocation || "").trim(),
    purchaseDate: resolvedDate.purchaseDate,
    dateSource: resolvedDate.dateSource,
    exifDateTag: resolvedDate.exifDateTag,
    receiptRegionLabel,
    sourceFileName: params.sourceFileName,
    currency: (extracted.currency || "USD").trim().toUpperCase() || "USD",
    paymentMethod: (extracted.paymentMethod || "").trim(),
    subtotalCents,
    taxCents,
    discountCents,
    totalCents,
    notes: "",
    extractionSource: "gemini",
    extractionConfidence:
      typeof extracted.confidence === "number" &&
      Number.isFinite(extracted.confidence)
        ? Math.max(0, Math.min(1, Number(extracted.confidence.toFixed(2))))
        : 0.9,
    warnings,
    imageFilename: params.savedImage?.filename ?? null,
    imageMime: params.savedImage?.mimeType ?? null,
    items,
  };
}

/**
 * Extracts ONE OR MORE distinct receipts from a single image, PDF, or text payload.
 */
export async function extractReceiptsFromInput(params: {
  fileBuffer?: Buffer;
  fileMime?: string;
  sourceFileName?: string | null;
  receiptText?: string;
}): Promise<ExtractedReceiptDraft[]> {
  const timezone = getGrocerySetting("timezone") || DEFAULT_GROCERY_TIMEZONE;
  const today = getZonedToday(timezone);
  const sourceFileName = params.sourceFileName?.trim() || null;

  let savedImage: { filename: string; mimeType: string } | null = null;
  if (params.fileBuffer && params.fileMime) {
    savedImage = saveReceiptBinary(params.fileBuffer, params.fileMime);
  }
  const exifDate = extractExifDateFromBuffer(params.fileBuffer, params.fileMime);

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    if (params.receiptText?.trim()) {
      return heuristicParseReceiptTexts(
        params.receiptText,
        today.date,
        exifDate,
        savedImage?.filename ?? null,
        savedImage?.mimeType ?? null,
        sourceFileName,
        "GEMINI_API_KEY is not configured — parsed text heuristically. Review and adjust line items before saving."
      );
    }
    const resolvedDate = resolvePurchaseDate({
      exifDate,
      todayDate: today.date,
    });
    const warnings = [
      "GEMINI_API_KEY is not configured. Your receipt image is attached — enter the store, total, and items manually below.",
    ];
    if (resolvedDate.dateWarning) warnings.push(resolvedDate.dateWarning);
    return [
      {
        storeName: "",
        storeLocation: "",
        purchaseDate: resolvedDate.purchaseDate,
        dateSource: resolvedDate.dateSource,
        exifDateTag: resolvedDate.exifDateTag,
        receiptRegionLabel: null,
        sourceFileName,
        currency: "USD",
        paymentMethod: "",
        subtotalCents: 0,
        taxCents: 0,
        discountCents: 0,
        totalCents: 0,
        notes: "",
        extractionSource: "manual",
        extractionConfidence: 0,
        warnings,
        imageFilename: savedImage?.filename ?? null,
        imageMime: savedImage?.mimeType ?? null,
        items: [],
      },
    ];
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const candidateModels = Array.from(
    new Set([primaryModel, "gemini-2.5-flash"])
  );

  let extractedList: GeminiExtractedReceipt[] | null = null;
  for (const model of candidateModels) {
    extractedList = await callGeminiExtraction({
      apiKey,
      model,
      fileBuffer: params.fileBuffer,
      fileMime: params.fileMime,
      receiptText: params.receiptText,
      todayDate: today.date,
    });
    if (extractedList && extractedList.length > 0) break;
  }

  if (!extractedList || extractedList.length === 0) {
    if (params.receiptText?.trim()) {
      return heuristicParseReceiptTexts(
        params.receiptText,
        today.date,
        exifDate,
        savedImage?.filename ?? null,
        savedImage?.mimeType ?? null,
        sourceFileName,
        "AI receipt extraction was temporarily unavailable — fell back to local text parsing. Please review values."
      );
    }
    const resolvedDate = resolvePurchaseDate({
      exifDate,
      todayDate: today.date,
    });
    const warnings = [
      "AI receipt extraction failed or timed out. Your receipt file was saved — you can retry or fill in the items below.",
    ];
    if (resolvedDate.dateWarning) warnings.push(resolvedDate.dateWarning);
    return [
      {
        storeName: "",
        storeLocation: "",
        purchaseDate: resolvedDate.purchaseDate,
        dateSource: resolvedDate.dateSource,
        exifDateTag: resolvedDate.exifDateTag,
        receiptRegionLabel: null,
        sourceFileName,
        currency: "USD",
        paymentMethod: "",
        subtotalCents: 0,
        taxCents: 0,
        discountCents: 0,
        totalCents: 0,
        notes: "",
        extractionSource: "manual",
        extractionConfidence: 0,
        warnings,
        imageFilename: savedImage?.filename ?? null,
        imageMime: savedImage?.mimeType ?? null,
        items: [],
      },
    ];
  }

  return extractedList.map((extracted, index) =>
    mapGeminiReceiptToDraft({
      extracted,
      index,
      totalDetected: extractedList!.length,
      exifDate,
      todayDate: today.date,
      savedImage,
      sourceFileName,
    })
  );
}

/**
 * Backwards-compatible single-receipt helper returning the first extracted draft.
 */
export async function extractReceiptInformation(params: {
  fileBuffer?: Buffer;
  fileMime?: string;
  sourceFileName?: string | null;
  receiptText?: string;
}): Promise<ExtractedReceiptDraft> {
  const drafts = await extractReceiptsFromInput(params);
  return drafts[0];
}
