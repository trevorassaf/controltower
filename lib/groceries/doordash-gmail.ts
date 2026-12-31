import { getZonedToday } from "./analytics";
import {
  clearGmailSkippedCache,
  createReceipt,
  DEFAULT_GROCERY_TIMEZONE,
  deleteGrocerySetting,
  getEncryptedGrocerySetting,
  getGrocerySetting,
  getKnownGmailMessageIds,
  markGmailMessageSkipped,
  sanitizeCategory,
  setEncryptedGrocerySetting,
  setGrocerySetting,
} from "./db";
import {
  GROCERY_CATEGORIES,
  type GmailSyncStatus,
  type GroceryReceipt,
  type ReceiptItemInput,
} from "./types";

export interface StoredGmailTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch seconds
  email: string;
  scope?: string;
}

const GMAIL_TOKEN_SETTING_KEY = "google_gmail_tokens";
const GMAIL_LAST_SYNC_AT_KEY = "gmail_doordash_last_sync_at";
const GMAIL_LAST_SYNC_SUMMARY_KEY = "gmail_doordash_last_sync_summary";

export function saveGmailTokens(tokens: StoredGmailTokens): void {
  const existing = getEncryptedGrocerySetting<StoredGmailTokens>(
    GMAIL_TOKEN_SETTING_KEY
  );
  setEncryptedGrocerySetting(GMAIL_TOKEN_SETTING_KEY, {
    ...tokens,
    refreshToken: tokens.refreshToken || existing?.refreshToken,
  });
}

export function clearGmailTokens(): void {
  deleteGrocerySetting(GMAIL_TOKEN_SETTING_KEY);
}

export function getGmailConnectionStatus(): GmailSyncStatus {
  const stored = getEncryptedGrocerySetting<StoredGmailTokens>(
    GMAIL_TOKEN_SETTING_KEY
  );
  return {
    connected: Boolean(stored?.accessToken),
    email: stored?.email ?? null,
    lastSyncedAt: getGrocerySetting(GMAIL_LAST_SYNC_AT_KEY),
    lastSyncSummary: getGrocerySetting(GMAIL_LAST_SYNC_SUMMARY_KEY),
  };
}

export async function getValidGmailAccessToken(): Promise<string> {
  const stored = getEncryptedGrocerySetting<StoredGmailTokens>(
    GMAIL_TOKEN_SETTING_KEY
  );
  if (!stored) {
    throw new Error(
      "Gmail sync is not connected yet. Click 'Connect Gmail' first."
    );
  }

  const now = Math.floor(Date.now() / 1000);
  if (stored.accessToken && stored.expiresAt > now + 90) {
    return stored.accessToken;
  }

  if (!stored.refreshToken) {
    throw new Error(
      "Gmail token expired and no refresh token was saved. Please reconnect Gmail."
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) {
    throw new Error(
      "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not configured."
    );
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: stored.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(
      "Failed to refresh Gmail access token. Please reconnect Gmail."
    );
  }

  const refreshed = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
  };

  if (!refreshed.access_token) {
    throw new Error("Google OAuth refresh returned no access token.");
  }

  saveGmailTokens({
    accessToken: refreshed.access_token,
    refreshToken: stored.refreshToken,
    expiresAt: now + (refreshed.expires_in ?? 3500),
    email: stored.email,
    scope: refreshed.scope ?? stored.scope,
  });

  return refreshed.access_token;
}

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

interface GmailMessageDetail {
  id: string;
  internalDate?: string;
  snippet?: string;
  payload?: GmailMessagePart & {
    headers?: Array<{ name: string; value: string }>;
  };
}

function decodeBase64Url(input: string): string {
  try {
    return Buffer.from(input, "base64url").toString("utf8");
  } catch {
    return "";
  }
}

export function stripHtmlToReadableText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:tr|p|div|li|h[1-6]|table)>/gi, "\n")
    .replace(/<\/t[dh]>/gi, "  ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#\d+;/g, " ")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function extractEmailBodyText(payload?: GmailMessagePart): string {
  if (!payload) return "";
  const plainParts: string[] = [];
  const htmlParts: string[] = [];

  const walk = (part: GmailMessagePart) => {
    const mime = (part.mimeType || "").toLowerCase();
    if (part.body?.data) {
      if (mime === "text/plain") {
        plainParts.push(decodeBase64Url(part.body.data));
      } else if (mime === "text/html") {
        htmlParts.push(decodeBase64Url(part.body.data));
      }
    }
    if (Array.isArray(part.parts)) {
      for (const child of part.parts) walk(child);
    }
  };
  walk(payload);

  const htmlText = htmlParts.map(stripHtmlToReadableText).join("\n\n").trim();
  const plainText = plainParts.join("\n\n").trim();
  // DoorDash HTML receipts usually have the full itemized table; prefer whichever has more detail
  if (htmlText.length > plainText.length * 1.2) {
    return htmlText.slice(0, 14_000);
  }
  return (plainText || htmlText).slice(0, 14_000);
}

function formatEpochInTimezone(epochMs: number, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(epochMs));
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback
  }
  return new Date(epochMs).toISOString().slice(0, 10);
}

export interface ParsedDoorDashEmail {
  isValidOrderReceipt: boolean;
  skipReason?: string;
  merchantName?: string;
  orderDate?: string;
  paymentMethod?: string;
  subtotal?: number;
  tax?: number;
  deliveryFee?: number;
  serviceFee?: number;
  tip?: number;
  discount?: number;
  total?: number;
  items?: Array<{
    name: string;
    category?: string;
    quantity?: number;
    unitPrice?: number;
    totalPrice?: number;
  }>;
}

export async function parseDoorDashEmailContent(params: {
  subject: string;
  from: string;
  emailDate: string;
  bodyText: string;
}): Promise<ParsedDoorDashEmail> {
  const fromGemini = await parseDoorDashEmailWithGemini(params);
  if (fromGemini) return fromGemini;
  return heuristicParseDoorDashEmail({
    subject: params.subject,
    bodyText: params.bodyText,
    fallbackDate: params.emailDate,
  });
}

function dollarsToCents(n: number | undefined): number {
  if (typeof n !== "number" || !Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n * 100));
}

function heuristicParseDoorDashEmail(params: {
  subject: string;
  bodyText: string;
  fallbackDate: string;
}): ParsedDoorDashEmail {
  const combined = `${params.subject}\n${params.bodyText}`;
  if (
    /\b(?:cancelled|canceled|refund|dashpass\s+membership|verify\s+your|reset\s+your\s+password|promo\s+code|get\s+\$\d+\s+off)\b/i.test(
      params.subject
    )
  ) {
    return { isValidOrderReceipt: false, skipReason: "Non-receipt DoorDash email" };
  }

  const totalMatch = combined.match(
    /\b(?:total\s+charged|order\s+total|grand\s+total|total)\s*[:$]?\s*\$(\d+(?:\.\d{2})?)/i
  );
  if (!totalMatch) {
    return { isValidOrderReceipt: false, skipReason: "No order total found" };
  }

  const merchantFromSubject = params.subject.match(
    /(?:order\s+(?:confirmation|receipt)\s+(?:for\s+.*?\s+)?from|order\s+from)\s+(.+?)(?:\s*[-|!]|$)/i
  );
  const merchantName = (merchantFromSubject?.[1] || "DoorDash Merchant").trim();

  const pickDollar = (re: RegExp): number => {
    const m = combined.match(re);
    return m ? Number(m[1]) || 0 : 0;
  };

  const heuristicItems: NonNullable<ParsedDoorDashEmail["items"]> = [];
  for (const rawLine of params.bodyText.split(/\r?\n/)) {
    const line = rawLine.trim();
    const itemMatch = line.match(
      /^(?:(\d+)\s*[x×]\s+)?([A-Za-z][^$\n]{2,80}?)\s+\$(\d+(?:\.\d{2})?)$/
    );
    if (!itemMatch) continue;
    const label = itemMatch[2].replace(/[:\-]+$/, "").trim();
    if (
      /^(?:subtotal|delivery\s+fee|service\s+fee|estimated\s+tax|tax|taxes|dasher\s+tip|tip|discount|promo|total|total\s+charged|order\s+total)$/i.test(
        label
      )
    ) {
      continue;
    }
    const qty = itemMatch[1] ? Number(itemMatch[1]) : 1;
    const totalPrice = Number(itemMatch[3]) || 0;
    if (totalPrice > 0) {
      heuristicItems.push({
        name: label,
        category: "prepared_deli",
        quantity: qty > 0 ? qty : 1,
        unitPrice: qty > 0 ? Number((totalPrice / qty).toFixed(2)) : totalPrice,
        totalPrice,
      });
    }
  }

  return {
    isValidOrderReceipt: true,
    merchantName,
    orderDate: params.fallbackDate,
    subtotal: pickDollar(/\bsubtotal\s*[:$]?\s*\$(\d+(?:\.\d{2})?)/i),
    tax: pickDollar(/\b(?:estimated\s+)?tax(?:es)?\s*[:$]?\s*\$(\d+(?:\.\d{2})?)/i),
    deliveryFee: pickDollar(/\bdelivery\s+fee\s*[:$]?\s*\$(\d+(?:\.\d{2})?)/i),
    serviceFee: pickDollar(/\b(?:service\s+fee|fees?\s*&\s*estimated\s+tax)\s*[:$]?\s*\$(\d+(?:\.\d{2})?)/i),
    tip: pickDollar(/\b(?:dasher\s+)?tip\s*[:$]?\s*\$(\d+(?:\.\d{2})?)/i),
    discount: pickDollar(/\b(?:discount|promo|dashpass\s+savings?)\s*[:$-]?\s*-?\$(\d+(?:\.\d{2})?)/i),
    total: Number(totalMatch[1]) || 0,
    items: heuristicItems,
  };
}

async function parseDoorDashEmailWithGemini(params: {
  subject: string;
  from: string;
  emailDate: string;
  bodyText: string;
}): Promise<ParsedDoorDashEmail | null> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
  const candidateModels = Array.from(
    new Set([primaryModel, "gemini-2.5-flash"])
  );

  const systemInstruction = [
    "You are a precision parser for DoorDash Gmail emails.",
    "Determine whether the email is an actual completed/confirmed DoorDash food/grocery ORDER RECEIPT (not a promotional ad, cancellation, refund notice, DashPass subscription billing, driver review prompt, or delivery-status ping without a receipt total).",
    "RULES:",
    "1. Set isValidOrderReceipt = false if this is NOT an order receipt with a real charged total > 0 (e.g. promo email, cancelled order, refund, marketing, or status update without itemized receipt/total).",
    "2. Extract the clean restaurant or store name in merchantName (e.g. 'Chipotle', 'Sweetgreen', 'Safeway' — never 'DoorDash').",
    "3. Extract orderDate as YYYY-MM-DD (use the emailDate fallback if the body omits the year or full date).",
    "4. Separate monetary breakdown cleanly as positive decimals (dollars, NOT cents): subtotal, tax, deliveryFee, serviceFee, tip (Dasher tip), discount (DashPass/promo savings as positive number), and final total charged.",
    "5. Extract every ordered food/grocery item into items[] (do NOT include subtotal, tax, fees, tips, or discounts as items). Assign category from: " +
      GROCERY_CATEGORIES.join(", ") +
      " (use 'prepared_deli' for restaurant meals/entrees, 'beverages' for drinks, 'snacks' for desserts/sides, or the matching grocery category for grocery orders).",
  ].join("\n");

  const responseSchema = {
    type: "OBJECT",
    properties: {
      isValidOrderReceipt: { type: "BOOLEAN" },
      skipReason: { type: "STRING" },
      merchantName: { type: "STRING" },
      orderDate: { type: "STRING" },
      paymentMethod: { type: "STRING" },
      subtotal: { type: "NUMBER" },
      tax: { type: "NUMBER" },
      deliveryFee: { type: "NUMBER" },
      serviceFee: { type: "NUMBER" },
      tip: { type: "NUMBER" },
      discount: { type: "NUMBER" },
      total: { type: "NUMBER" },
      items: {
        type: "ARRAY",
        items: {
          type: "OBJECT",
          properties: {
            name: { type: "STRING" },
            category: { type: "STRING", enum: GROCERY_CATEGORIES },
            quantity: { type: "NUMBER" },
            unitPrice: { type: "NUMBER" },
            totalPrice: { type: "NUMBER" },
          },
          required: ["name", "totalPrice"],
        },
      },
    },
    required: [
      "isValidOrderReceipt",
      "merchantName",
      "orderDate",
      "subtotal",
      "tax",
      "deliveryFee",
      "serviceFee",
      "tip",
      "discount",
      "total",
      "items",
    ],
  };

  for (const model of candidateModels) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent`;
    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema,
    };
    if (/gemini-3/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingLevel: "LOW" };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `From: ${params.from}\nSubject: ${params.subject}\nEmail Date: ${params.emailDate}\n\nEmail Body:\n${params.bodyText}`,
                },
              ],
            },
          ],
          generationConfig,
        }),
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!raw) continue;
      return JSON.parse(raw) as ParsedDoorDashEmail;
    } catch {
      continue;
    } finally {
      clearTimeout(timeout);
    }
  }
  return null;
}

export interface DoorDashSyncResult {
  scannedMessages: number;
  alreadyProcessed: number;
  importedCount: number;
  skippedNonReceipts: number;
  errorCount: number;
  importedOrders: GroceryReceipt[];
  summary: string;
  coalesced?: boolean;
}

declare global {
  var __controlTowerGmailSyncInFlight: Promise<DoorDashSyncResult> | undefined;
  var __controlTowerDoorDashSchedulerStarted: boolean | undefined;
}

async function runDoorDashSyncCore(options?: {
  daysBack?: number;
  maxMessages?: number;
  rescanSkipped?: boolean;
  mode?: "manual" | "poll" | "background";
}): Promise<DoorDashSyncResult> {
  const mode = options?.mode ?? "manual";
  const accessToken = await getValidGmailAccessToken();
  const timezone = getGrocerySetting("timezone") || DEFAULT_GROCERY_TIMEZONE;
  const today = getZonedToday(timezone);

  const defaultDays = mode === "poll" ? 7 : mode === "background" ? 14 : 120;
  const defaultMax = mode === "poll" ? 20 : mode === "background" ? 40 : 80;
  const daysBack = Math.min(Math.max(options?.daysBack ?? defaultDays, 1), 365);
  const maxMessages = Math.min(Math.max(options?.maxMessages ?? defaultMax, 1), 150);

  if (options?.rescanSkipped) {
    clearGmailSkippedCache();
  }

  const query = `from:doordash.com newer_than:${daysBack}d (subject:"Order Confirmation" OR subject:"Your DoorDash order" OR subject:"order from" OR subject:"receipt" OR "Subtotal") -subject:"cancelled" -subject:"canceled" -subject:"DashPass"`;

  // List matching Gmail message IDs (paginated up to maxMessages)
  const messageIds: string[] = [];
  let pageToken: string | undefined;

  while (messageIds.length < maxMessages) {
    const url = new URL(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages"
    );
    url.searchParams.set("q", query);
    url.searchParams.set(
      "maxResults",
      String(Math.min(100, maxMessages - messageIds.length))
    );
    if (pageToken) url.searchParams.set("pageToken", pageToken);

    const listRes = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });

    if (!listRes.ok) {
      const errText = await listRes.text().catch(() => "");
      if (listRes.status === 401 || listRes.status === 403) {
        throw new Error(
          "Gmail API permission denied or token expired. Click 'Connect Gmail' to re-authorize read-only Gmail access."
        );
      }
      throw new Error(
        `Gmail API search failed (HTTP ${listRes.status}): ${errText.slice(0, 180)}`
      );
    }

    const listData = (await listRes.json()) as {
      messages?: Array<{ id: string }>;
      nextPageToken?: string;
    };

    if (Array.isArray(listData.messages)) {
      for (const m of listData.messages) {
        if (m.id) messageIds.push(m.id);
      }
    }
    pageToken = listData.nextPageToken;
    if (!pageToken) break;
  }

  const knownIds = getKnownGmailMessageIds();
  const unseenIds = messageIds.filter((id) => !knownIds.has(id));
  const alreadyProcessed = messageIds.length - unseenIds.length;

  const importedOrders: GroceryReceipt[] = [];
  let skippedNonReceipts = 0;
  let errorCount = 0;

  // Fetch & parse unseen emails with bounded concurrency (3 workers)
  let cursor = 0;
  const concurrency = Math.min(3, Math.max(1, unseenIds.length));

  const worker = async () => {
    while (cursor < unseenIds.length) {
      const msgId = unseenIds[cursor++];
      try {
        const msgRes = await fetch(
          `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
            msgId
          )}?format=full`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
            cache: "no-store",
          }
        );
        if (!msgRes.ok) {
          errorCount += 1;
          continue;
        }
        const detail = (await msgRes.json()) as GmailMessageDetail;
        const headers = detail.payload?.headers ?? [];
        const getHeader = (name: string) =>
          headers.find((h) => h.name.toLowerCase() === name.toLowerCase())
            ?.value ?? "";

        const subject = getHeader("Subject");
        const from = getHeader("From");
        const internalMs = detail.internalDate
          ? Number(detail.internalDate)
          : Date.now();
        const emailDate = formatEpochInTimezone(
          Number.isFinite(internalMs) ? internalMs : Date.now(),
          timezone
        );
        const bodyText =
          extractEmailBodyText(detail.payload) || detail.snippet || "";

        if (!bodyText.trim()) {
          markGmailMessageSkipped(msgId, "Empty email body");
          skippedNonReceipts += 1;
          continue;
        }

        const parsed =
          (await parseDoorDashEmailWithGemini({
            subject,
            from,
            emailDate,
            bodyText,
          })) ??
          heuristicParseDoorDashEmail({
            subject,
            bodyText,
            fallbackDate: emailDate,
          });

        const totalCents = dollarsToCents(parsed.total);
        if (!parsed.isValidOrderReceipt || totalCents <= 0) {
          markGmailMessageSkipped(
            msgId,
            parsed.skipReason || "Not an order receipt"
          );
          skippedNonReceipts += 1;
          continue;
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

        const created = createReceipt({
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
          notes: subject ? `Gmail: ${subject.slice(0, 120)}` : "Synced from Gmail",
          externalId: `gmail:${msgId}`,
          extractionSource: "gmail",
          extractionConfidence: 0.95,
          isDemo: false,
          items,
        });

        importedOrders.push(created);
      } catch (err) {
        // Ignore unique constraint race if already imported
        const msg = err instanceof Error ? err.message : String(err);
        if (/UNIQUE constraint/i.test(msg)) {
          continue;
        }
        console.warn("[groceries/doordash-gmail] Failed message", msgId, msg);
        errorCount += 1;
      }
    }
  };

  if (unseenIds.length > 0) {
    await Promise.all(Array.from({ length: concurrency }, () => worker()));
  }

  const summary =
    importedOrders.length > 0
      ? `Imported ${importedOrders.length} new DoorDash ${
          importedOrders.length === 1 ? "order" : "orders"
        } (checked ${messageIds.length} emails, ${alreadyProcessed} already synced, ${skippedNonReceipts} non-receipts skipped).`
      : `Up to date — checked ${messageIds.length} emails (${alreadyProcessed} already synced, ${skippedNonReceipts} non-receipts skipped).`;

  setGrocerySetting(GMAIL_LAST_SYNC_AT_KEY, new Date().toISOString());
  if (mode === "manual" || importedOrders.length > 0) {
    setGrocerySetting(GMAIL_LAST_SYNC_SUMMARY_KEY, summary);
  }

  return {
    scannedMessages: messageIds.length,
    alreadyProcessed,
    importedCount: importedOrders.length,
    skippedNonReceipts,
    errorCount,
    importedOrders,
    summary,
  };
}

export async function syncDoorDashFromGmail(options?: {
  daysBack?: number;
  maxMessages?: number;
  rescanSkipped?: boolean;
  mode?: "manual" | "poll" | "background";
}): Promise<DoorDashSyncResult> {
  const mode = options?.mode ?? "manual";

  // Coalesce concurrent syncs so background timers, 30s active polls, and manual clicks never race
  if (globalThis.__controlTowerGmailSyncInFlight) {
    if (mode !== "manual") {
      return {
        scannedMessages: 0,
        alreadyProcessed: 0,
        importedCount: 0,
        skippedNonReceipts: 0,
        errorCount: 0,
        importedOrders: [],
        summary: "Sync already in progress.",
        coalesced: true,
      };
    }
    return globalThis.__controlTowerGmailSyncInFlight;
  }

  const runPromise = runDoorDashSyncCore(options).finally(() => {
    globalThis.__controlTowerGmailSyncInFlight = undefined;
  });
  globalThis.__controlTowerGmailSyncInFlight = runPromise;
  return runPromise;
}

const BACKGROUND_SYNC_INTERVAL_MS = 2 * 60 * 60 * 1000; // 2 hours
const STARTUP_STALE_THRESHOLD_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Starts the server-side automatic Gmail DoorDash sync loop (every 2 hours).
 * Safe to invoke from Next.js instrumentation.ts; runs as an idempotent singleton.
 */
export function startDoorDashAutoSyncScheduler(): void {
  if (globalThis.__controlTowerDoorDashSchedulerStarted) return;
  globalThis.__controlTowerDoorDashSchedulerStarted = true;

  const triggerBackgroundSync = async (reason: string) => {
    try {
      const status = getGmailConnectionStatus();
      if (!status.connected) return;
      const result = await syncDoorDashFromGmail({
        daysBack: 14,
        maxMessages: 40,
        mode: "background",
      });
      if (result.importedCount > 0) {
        console.log(
          `[groceries/doordash-auto-sync] (${reason}) ${result.summary}`
        );
      }
    } catch (err) {
      console.warn(
        `[groceries/doordash-auto-sync] (${reason}) skipped:`,
        err instanceof Error ? err.message : String(err)
      );
    }
  };

  // Gentle check 25s after server boot if Gmail is connected and stale (>30m)
  const startupTimer = setTimeout(() => {
    try {
      const status = getGmailConnectionStatus();
      if (!status.connected) return;
      const lastMs = status.lastSyncedAt ? Date.parse(status.lastSyncedAt) : 0;
      if (!lastMs || Date.now() - lastMs > STARTUP_STALE_THRESHOLD_MS) {
        void triggerBackgroundSync("startup");
      }
    } catch {
      // Ignore startup DB readiness errors
    }
  }, 25_000);
  startupTimer.unref?.();

  // Periodic 2-hour background sync
  const intervalTimer = setInterval(() => {
    void triggerBackgroundSync("scheduled-2h");
  }, BACKGROUND_SYNC_INTERVAL_MS);
  intervalTimer.unref?.();
}
