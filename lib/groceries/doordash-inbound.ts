import crypto from "node:crypto";
import { getZonedToday } from "./analytics";
import {
  createReceipt,
  DEFAULT_GROCERY_TIMEZONE,
  getGroceryDb,
  getGrocerySetting,
  sanitizeCategory,
  setGrocerySetting,
} from "./db";
import {
  parseDoorDashEmailContent,
  stripHtmlToReadableText,
} from "./doordash-gmail";
import type {
  DoorDashInboundStatus,
  GroceryReceipt,
  ReceiptItemInput,
} from "./types";

const INBOUND_LAST_AT_KEY = "doordash_inbound_last_at";
const INBOUND_LAST_SUMMARY_KEY = "doordash_inbound_last_summary";
const FORWARDING_CONFIRM_KEY = "gmail_forwarding_confirmation";

export interface StoredForwardingConfirmation {
  receivedAt: string;
  subject: string;
  confirmationCode: string | null;
  confirmationUrl: string | null;
  snippet: string;
}

export function getDoorDashInboundStatus(): DoorDashInboundStatus {
  const configured = Boolean(process.env.DOORDASH_INBOUND_SECRET?.trim());
  let pendingConfirmation: StoredForwardingConfirmation | null = null;
  const rawConfirm = getGrocerySetting(FORWARDING_CONFIRM_KEY);
  if (rawConfirm) {
    try {
      pendingConfirmation = JSON.parse(
        rawConfirm
      ) as StoredForwardingConfirmation;
    } catch {
      pendingConfirmation = null;
    }
  }
  return {
    webhookConfigured: configured,
    lastReceivedAt: getGrocerySetting(INBOUND_LAST_AT_KEY),
    lastSummary: getGrocerySetting(INBOUND_LAST_SUMMARY_KEY),
    pendingConfirmation,
  };
}

export function clearPendingForwardingConfirmation(): void {
  const db = getGroceryDb();
  db.prepare("DELETE FROM grocery_settings WHERE key = ?").run(
    FORWARDING_CONFIRM_KEY
  );
}

export function verifyInboundSecret(provided: string | null | undefined): boolean {
  const expected = process.env.DOORDASH_INBOUND_SECRET?.trim() ?? "";
  if (!expected || !provided) return false;
  const a = Buffer.from(provided.trim());
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// === Lightweight RFC-822 / MIME Email & MBOX Parser (zero external dependencies) ===

export interface ParsedMimeMessage {
  messageId: string;
  from: string;
  subject: string;
  date: string;
  text: string;
  html: string;
}

function decodeQuotedPrintable(input: string): string {
  const softJoined = input.replace(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let i = 0; i < softJoined.length; i++) {
    if (
      softJoined[i] === "=" &&
      i + 2 < softJoined.length &&
      /^[0-9A-Fa-f]{2}$/.test(softJoined.slice(i + 1, i + 3))
    ) {
      bytes.push(parseInt(softJoined.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(softJoined.charCodeAt(i) & 0xff);
    }
  }
  return Buffer.from(bytes).toString("utf8");
}

function decodeMimeWord(headerValue: string): string {
  return headerValue.replace(
    /=\?([^?]+)\?([BQ])\?([^?]+)\?=/gi,
    (_m, _charset: string, enc: string, data: string) => {
      try {
        if (enc.toUpperCase() === "B") {
          return Buffer.from(data, "base64").toString("utf8");
        }
        return decodeQuotedPrintable(data.replace(/_/g, " "));
      } catch {
        return data;
      }
    }
  );
}

function parseHeadersBlock(rawHeaderBlock: string): Record<string, string> {
  const unfolded = rawHeaderBlock.replace(/\r?\n[ \t]+/g, " ");
  const headers: Record<string, string> = {};
  for (const line of unfolded.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = decodeMimeWord(line.slice(colon + 1).trim());
    if (!headers[key]) headers[key] = val;
  }
  return headers;
}

function decodeTransferEncoding(body: string, encoding: string): string {
  const enc = encoding.trim().toLowerCase();
  if (enc === "base64") {
    try {
      return Buffer.from(body.replace(/\s+/g, ""), "base64").toString("utf8");
    } catch {
      return body;
    }
  }
  if (enc === "quoted-printable") {
    return decodeQuotedPrintable(body);
  }
  return body;
}

function extractMimeParts(
  rawSection: string,
  out: { plain: string[]; html: string[] },
  depth = 0
): void {
  if (depth > 6) return;
  const splitMatch = rawSection.match(/\r?\n\r?\n/);
  if (!splitMatch || splitMatch.index === undefined) return;

  const headerStr = rawSection.slice(0, splitMatch.index);
  const bodyStr = rawSection.slice(splitMatch.index + splitMatch[0].length);
  const headers = parseHeadersBlock(headerStr);
  const contentType = (headers["content-type"] || "text/plain").toLowerCase();
  const encoding = headers["content-transfer-encoding"] || "7bit";

  const boundaryMatch = headers["content-type"]?.match(
    /boundary\s*=\s*(?:"([^"]+)"|([^\s;]+))/i
  );
  if (contentType.startsWith("multipart/") && boundaryMatch) {
    const boundary = boundaryMatch[1] || boundaryMatch[2];
    const delimiter = `--${boundary}`;
    const chunks = bodyStr.split(delimiter);
    for (let i = 1; i < chunks.length; i++) {
      const part = chunks[i];
      if (!part || part.startsWith("--")) break;
      const trimmedPart = part.replace(/^\r?\n/, "");
      extractMimeParts(trimmedPart, out, depth + 1);
    }
    return;
  }

  if (contentType.startsWith("text/plain")) {
    out.plain.push(decodeTransferEncoding(bodyStr, encoding));
  } else if (contentType.startsWith("text/html")) {
    out.html.push(decodeTransferEncoding(bodyStr, encoding));
  }
}

export function parseRawMimeEmail(rawEmail: string): ParsedMimeMessage {
  const splitMatch = rawEmail.match(/\r?\n\r?\n/);
  const headerStr =
    splitMatch && splitMatch.index !== undefined
      ? rawEmail.slice(0, splitMatch.index)
      : rawEmail;
  const headers = parseHeadersBlock(headerStr);

  const parts = { plain: [] as string[], html: [] as string[] };
  extractMimeParts(rawEmail, parts, 0);

  return {
    messageId: (headers["message-id"] || "").replace(/[<>]/g, "").trim(),
    from: headers["from"] || "",
    subject: headers["subject"] || "",
    date: headers["date"] || "",
    text: parts.plain.join("\n\n").trim(),
    html: parts.html.join("\n\n").trim(),
  };
}

/**
 * Splits a Google Takeout `.mbox` archive into individual RFC-822 messages.
 */
export function splitMboxMessages(mboxContent: string): string[] {
  const normalized = mboxContent.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");
  const messages: string[] = [];
  let current: string[] = [];

  for (const line of lines) {
    // MBOX message separator line: "From <sender> <timestamp>"
    if (/^From \S+ /.test(line)) {
      if (current.length > 0) {
        messages.push(current.join("\n"));
        current = [];
      }
      continue;
    }
    // Unescape MBOXO ">From " quoting
    current.push(line.startsWith(">From ") ? line.slice(1) : line);
  }
  if (current.length > 0) {
    messages.push(current.join("\n"));
  }
  return messages.filter((m) => m.trim().length > 40);
}

function parseEmailDateToYmd(rawDate: string | undefined, timezone: string, fallback: string): string {
  if (!rawDate) return fallback;
  const trimmed = rawDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const ms = Date.parse(trimmed);
  if (!Number.isNaN(ms)) {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).formatToParts(new Date(ms));
      const y = parts.find((p) => p.type === "year")?.value;
      const m = parts.find((p) => p.type === "month")?.value;
      const d = parts.find((p) => p.type === "day")?.value;
      if (y && m && d) return `${y}-${m}-${d}`;
    } catch {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }
  return fallback;
}

function computeDedupeExternalId(params: {
  messageId?: string;
  from: string;
  subject: string;
  date: string;
  bodyText: string;
  prefix: "inbound" | "import";
}): string {
  const cleanMsgId = (params.messageId || "")
    .replace(/[<>]/g, "")
    .trim();
  if (cleanMsgId) {
    return `${params.prefix}:${cleanMsgId.slice(0, 180)}`;
  }
  const digest = crypto
    .createHash("sha256")
    .update(
      `${params.from.toLowerCase()}|${params.subject.toLowerCase()}|${params.date}|${params.bodyText.slice(0, 600)}`
    )
    .digest("hex")
    .slice(0, 24);
  return `${params.prefix}:sha-${digest}`;
}

function isExternalIdAlreadyImported(externalId: string): boolean {
  const db = getGroceryDb();
  const row = db
    .prepare("SELECT id FROM receipts WHERE external_id = ? LIMIT 1")
    .get(externalId) as { id: number } | undefined;
  return Boolean(row);
}

function maybeCaptureGmailForwardingConfirmation(params: {
  from: string;
  subject: string;
  bodyText: string;
}): StoredForwardingConfirmation | null {
  const isGoogleForwarding =
    /forwarding-noreply@google\.com/i.test(params.from) ||
    /gmail\s+forwarding\s+confirmation/i.test(params.subject);
  if (!isGoogleForwarding) return null;

  const urlMatch = params.bodyText.match(
    /https:\/\/mail-settings\.google\.com\/mail\/vf-[^\s<>)"']+/i
  );
  const codeMatch = params.bodyText.match(
    /confirmation\s+code\s*[:#]?\s*(\d{6,12})/i
  );

  const stored: StoredForwardingConfirmation = {
    receivedAt: new Date().toISOString(),
    subject: params.subject || "Gmail Forwarding Confirmation",
    confirmationCode: codeMatch?.[1] ?? null,
    confirmationUrl: urlMatch?.[0] ?? null,
    snippet: params.bodyText.slice(0, 420),
  };

  setGrocerySetting(FORWARDING_CONFIRM_KEY, JSON.stringify(stored));
  setGrocerySetting(INBOUND_LAST_AT_KEY, stored.receivedAt);
  setGrocerySetting(
    INBOUND_LAST_SUMMARY_KEY,
    "Received Gmail Forwarding Confirmation email — click the verification link in the DoorDash tab to finish setup."
  );
  return stored;
}

function dollarsToCents(n: number | undefined): number {
  if (typeof n !== "number" || !Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n * 100));
}

export interface IngestEmailOutcome {
  status: "imported" | "duplicate" | "skipped" | "forwarding_confirmation";
  receipt?: GroceryReceipt;
  reason?: string;
  confirmation?: StoredForwardingConfirmation;
}

export async function ingestDoorDashEmail(params: {
  messageId?: string;
  from: string;
  subject: string;
  date?: string;
  text?: string;
  html?: string;
  prefix: "inbound" | "import";
}): Promise<IngestEmailOutcome> {
  const timezone = getGrocerySetting("timezone") || DEFAULT_GROCERY_TIMEZONE;
  const today = getZonedToday(timezone);

  const htmlText = params.html ? stripHtmlToReadableText(params.html) : "";
  const plainText = (params.text || "").trim();
  const bodyText =
    htmlText.length > plainText.length * 1.2
      ? htmlText.slice(0, 14_000)
      : (plainText || htmlText).slice(0, 14_000);

  // Intercept Gmail's forwarding-address verification email so the user can confirm in 1 click from the UI
  const confirm = maybeCaptureGmailForwardingConfirmation({
    from: params.from,
    subject: params.subject,
    bodyText: `${plainText}\n${htmlText}`,
  });
  if (confirm) {
    return { status: "forwarding_confirmation", confirmation: confirm };
  }

  if (!bodyText.trim()) {
    return { status: "skipped", reason: "Empty email body" };
  }

  const emailDate = parseEmailDateToYmd(params.date, timezone, today.date);
  const externalId = computeDedupeExternalId({
    messageId: params.messageId,
    from: params.from,
    subject: params.subject,
    date: emailDate,
    bodyText,
    prefix: params.prefix,
  });

  if (isExternalIdAlreadyImported(externalId)) {
    return { status: "duplicate", reason: "Order already imported" };
  }

  const parsed = await parseDoorDashEmailContent({
    subject: params.subject,
    from: params.from,
    emailDate,
    bodyText,
  });

  const totalCents = dollarsToCents(parsed.total);
  if (!parsed.isValidOrderReceipt || totalCents <= 0) {
    return {
      status: "skipped",
      reason: parsed.skipReason || "Not a DoorDash order receipt",
    };
  }

  const rawDate = (parsed.orderDate || "").trim();
  const purchaseDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate)
    ? rawDate
    : emailDate || today.date;

  const items: ReceiptItemInput[] = Array.isArray(parsed.items)
    ? parsed.items
        .filter((it) => it && it.name?.trim())
        .map((it) => {
          const qty =
            typeof it.quantity === "number" &&
            Number.isFinite(it.quantity) &&
            it.quantity > 0
              ? Number(it.quantity.toFixed(2))
              : 1;
          const totalPriceCents = dollarsToCents(it.totalPrice);
          const unitPriceCents =
            typeof it.unitPrice === "number" &&
            Number.isFinite(it.unitPrice) &&
            it.unitPrice > 0
              ? dollarsToCents(it.unitPrice)
              : Math.round(totalPriceCents / qty);
          return {
            rawName: it.name.trim(),
            name: it.name.trim(),
            category: sanitizeCategory(it.category || "prepared_deli"),
            quantity: qty,
            unit: "ea",
            unitPriceCents,
            totalPriceCents,
            discountCents: 0,
            isOrganic: /\borg(?:anic)?\b/i.test(it.name),
          };
        })
    : [];

  try {
    const receipt = createReceipt({
      channel: "doordash",
      storeName: (parsed.merchantName || "DoorDash Order").trim(),
      purchaseDate,
      paymentMethod: (parsed.paymentMethod || "").trim(),
      subtotalCents: dollarsToCents(parsed.subtotal),
      taxCents: dollarsToCents(parsed.tax),
      deliveryFeeCents: dollarsToCents(parsed.deliveryFee),
      serviceFeeCents: dollarsToCents(parsed.serviceFee),
      tipCents: dollarsToCents(parsed.tip),
      discountCents: dollarsToCents(parsed.discount),
      totalCents,
      notes: params.subject
        ? `Email: ${params.subject.slice(0, 120)}`
        : "Imported DoorDash receipt",
      externalId,
      extractionSource: "gmail",
      extractionConfidence: 0.95,
      isDemo: false,
      items,
    });

    if (params.prefix === "inbound") {
      setGrocerySetting(INBOUND_LAST_AT_KEY, new Date().toISOString());
      setGrocerySetting(
        INBOUND_LAST_SUMMARY_KEY,
        `Auto-imported ${receipt.storeName} (${receipt.purchaseDate}) · $${(
          receipt.totalCents / 100
        ).toFixed(2)}`
      );
    }

    return { status: "imported", receipt };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/UNIQUE constraint/i.test(msg)) {
      return { status: "duplicate", reason: "Order already imported" };
    }
    throw err;
  }
}

// === DoorDash Data Export CSV Parser ===

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    if (inQuotes) {
      if (ch === '"' && csvText[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c.length > 0)) rows.push(row);
  }
  return rows;
}

function parseMoneyStringCents(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[$,\s]/g, "");
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(Math.abs(n) * 100));
}

export function importDoorDashCsv(csvText: string): {
  imported: GroceryReceipt[];
  duplicates: number;
  skipped: number;
} {
  const timezone = getGrocerySetting("timezone") || DEFAULT_GROCERY_TIMEZONE;
  const today = getZonedToday(timezone);
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) {
    return { imported: [], duplicates: 0, skipped: 0 };
  }

  const headers = rows[0].map((h) => h.toLowerCase().trim());
  const col = (...candidates: string[]) => {
    const exact = headers.findIndex((h) => candidates.includes(h));
    if (exact >= 0) return exact;
    return headers.findIndex((h) =>
      candidates.some((c) => {
        if (c === "total" && h.includes("subtotal")) return false;
        return h.includes(c);
      })
    );
  };

  const idxStore = col("store_name", "merchant", "restaurant", "store");
  const idxDate = col("created_at", "order_date", "date", "timestamp");
  const idxTotal = col("total", "grand_total", "amount", "charged");
  const idxSubtotal = col("subtotal");
  const idxTax = col("tax");
  const idxDelivery = col("delivery_fee", "delivery fee");
  const idxService = col("service_fee", "service fee");
  const idxTip = col("tip");
  const idxDiscount = col("discount", "promo", "savings");
  const idxItem = col("item", "product");
  const idxOrderId = col("order_id", "delivery_id", "id");
  const idxStatus = col("status", "cancelled", "canceled");

  const grouped = new Map<
    string,
    {
      storeName: string;
      purchaseDate: string;
      subtotalCents: number;
      taxCents: number;
      deliveryFeeCents: number;
      serviceFeeCents: number;
      tipCents: number;
      discountCents: number;
      totalCents: number;
      items: ReceiptItemInput[];
    }
  >();

  let skipped = 0;
  for (let r = 1; r < rows.length; r++) {
    const line = rows[r];
    if (idxStatus >= 0 && /cancel|refund/i.test(line[idxStatus] || "")) {
      skipped += 1;
      continue;
    }

    const storeName = (idxStore >= 0 ? line[idxStore] : "") || "DoorDash Order";
    const rawDate = idxDate >= 0 ? line[idxDate] : "";
    const purchaseDate = parseEmailDateToYmd(rawDate, timezone, today.date);
    const totalCents = parseMoneyStringCents(idxTotal >= 0 ? line[idxTotal] : "");
    const subtotalCents = parseMoneyStringCents(
      idxSubtotal >= 0 ? line[idxSubtotal] : ""
    );
    const taxCents = parseMoneyStringCents(idxTax >= 0 ? line[idxTax] : "");
    const deliveryFeeCents = parseMoneyStringCents(
      idxDelivery >= 0 ? line[idxDelivery] : ""
    );
    const serviceFeeCents = parseMoneyStringCents(
      idxService >= 0 ? line[idxService] : ""
    );
    const tipCents = parseMoneyStringCents(idxTip >= 0 ? line[idxTip] : "");
    const discountCents = parseMoneyStringCents(
      idxDiscount >= 0 ? line[idxDiscount] : ""
    );
    const itemName = idxItem >= 0 ? (line[idxItem] || "").trim() : "";
    const orderKey =
      (idxOrderId >= 0 && line[idxOrderId]) ||
      `${storeName}|${purchaseDate}|${totalCents || subtotalCents}`;

    const existing = grouped.get(orderKey);
    if (!existing) {
      grouped.set(orderKey, {
        storeName,
        purchaseDate,
        subtotalCents,
        taxCents,
        deliveryFeeCents,
        serviceFeeCents,
        tipCents,
        discountCents,
        totalCents:
          totalCents ||
          Math.max(
            0,
            subtotalCents +
              taxCents +
              deliveryFeeCents +
              serviceFeeCents +
              tipCents -
              discountCents
          ),
        items: itemName
          ? [
              {
                rawName: itemName,
                name: itemName,
                category: "prepared_deli",
                quantity: 1,
                unit: "ea",
                unitPriceCents: subtotalCents || totalCents,
                totalPriceCents: subtotalCents || totalCents,
              },
            ]
          : [],
      });
    } else if (itemName) {
      existing.items.push({
        rawName: itemName,
        name: itemName,
        category: "prepared_deli",
        quantity: 1,
        unit: "ea",
        unitPriceCents: 0,
        totalPriceCents: 0,
      });
    }
  }

  const imported: GroceryReceipt[] = [];
  let duplicates = 0;

  for (const [orderKey, order] of grouped.entries()) {
    if (order.totalCents <= 0) {
      skipped += 1;
      continue;
    }
    const extId = `csv:${crypto
      .createHash("sha256")
      .update(orderKey)
      .digest("hex")
      .slice(0, 24)}`;
    if (isExternalIdAlreadyImported(extId)) {
      duplicates += 1;
      continue;
    }
    const created = createReceipt({
      channel: "doordash",
      storeName: order.storeName,
      purchaseDate: order.purchaseDate,
      subtotalCents: order.subtotalCents,
      taxCents: order.taxCents,
      deliveryFeeCents: order.deliveryFeeCents,
      serviceFeeCents: order.serviceFeeCents,
      tipCents: order.tipCents,
      discountCents: order.discountCents,
      totalCents: order.totalCents,
      notes: "Imported from DoorDash CSV",
      externalId: extId,
      extractionSource: "gmail",
      extractionConfidence: 0.99,
      items: order.items,
    });
    imported.push(created);
  }

  return { imported, duplicates, skipped };
}
