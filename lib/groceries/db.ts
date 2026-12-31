import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  GROCERY_CATEGORIES,
  type GroceryCategory,
  type GroceryReceipt,
  type PurchaseChannel,
  type ReceiptItem,
  type ReceiptItemInput,
} from "./types";

export const DEFAULT_MONTHLY_BUDGET_CENTS = 210_000; // $2,100.00
export const DEFAULT_DOORDASH_BUDGET_CENTS = 50_000; // $500.00
export const DEFAULT_GROCERY_TIMEZONE =
  process.env.GROCERY_TIMEZONE?.trim() ||
  process.env.VOCAB_TIMEZONE?.trim() ||
  "America/Los_Angeles";

const SCHEMA_VERSION = 4;

declare global {
  var __controlTowerGroceryDb: DatabaseSync | undefined;
  var __controlTowerGrocerySchemaVersion: number | undefined;
}

export function getGroceryDbPath(): string {
  const envPath = process.env.GROCERY_DB_PATH?.trim();
  if (envPath) return envPath;
  const vocabPath = process.env.VOCAB_DB_PATH?.trim();
  if (vocabPath) {
    return path.join(path.dirname(vocabPath), "groceries.db");
  }
  return path.join(process.cwd(), "data", "groceries.db");
}

export function getReceiptsUploadDir(): string {
  const envDir = process.env.GROCERY_UPLOADS_DIR?.trim();
  if (envDir) return envDir;
  return path.join(path.dirname(getGroceryDbPath()), "receipts");
}

const STORE_ALIAS_RULES: Array<{ pattern: RegExp; canonical: string }> = [
  {
    pattern: /^costco(?:\s+(?:wholesale|warehouse|club|corp(?:oration)?))*$/i,
    canonical: "Costco",
  },
];

function stripTrailingStoreCode(raw: string): string {
  return raw
    .trim()
    .replace(/\s+(?:store|warehouse|location|branch)?\s*#?\d+\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalizeStoreName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  const base = stripTrailingStoreCode(trimmed);
  for (const rule of STORE_ALIAS_RULES) {
    if (rule.pattern.test(base)) {
      return rule.canonical;
    }
  }
  return trimmed;
}

export function normalizeStoreName(raw: string): string {
  const canonical = canonicalizeStoreName(raw);
  return stripTrailingStoreCode(canonical).toLowerCase();
}

export function normalizeItemName(raw: string): string {
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function sanitizeCategory(raw: string | undefined): GroceryCategory {
  const normalized = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s&-]+/g, "_");
  if ((GROCERY_CATEGORIES as string[]).includes(normalized)) {
    return normalized as GroceryCategory;
  }
  if (normalized.includes("prod") || normalized.includes("fruit") || normalized.includes("veg")) {
    return "produce";
  }
  if (
    normalized.includes("meat") ||
    normalized.includes("seafood") ||
    normalized.includes("fish") ||
    normalized.includes("poultry") ||
    normalized.includes("beef") ||
    normalized.includes("chicken")
  ) {
    return "meat_seafood";
  }
  if (normalized.includes("dairy") || normalized.includes("egg") || normalized.includes("milk") || normalized.includes("cheese")) {
    return "dairy_eggs";
  }
  if (normalized.includes("bak") || normalized.includes("bread") || normalized.includes("grain") || normalized.includes("cereal")) {
    return "bakery_grains";
  }
  if (normalized.includes("froz")) return "frozen";
  if (normalized.includes("bev") || normalized.includes("drink") || normalized.includes("coffee") || normalized.includes("tea")) {
    return "beverages";
  }
  if (normalized.includes("snack") || normalized.includes("candy") || normalized.includes("sweet") || normalized.includes("treat")) {
    return "snacks";
  }
  if (normalized.includes("deli") || normalized.includes("prep") || normalized.includes("ready")) {
    return "prepared_deli";
  }
  if (normalized.includes("house") || normalized.includes("clean") || normalized.includes("paper") || normalized.includes("personal")) {
    return "household";
  }
  if (normalized.includes("pantry") || normalized.includes("dry") || normalized.includes("can") || normalized.includes("sauce") || normalized.includes("spice")) {
    return "pantry";
  }
  return "other";
}

function ensureSchema(db: DatabaseSync): void {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      store_name TEXT NOT NULL,
      normalized_store TEXT NOT NULL,
      store_location TEXT NOT NULL DEFAULT '',
      purchase_date TEXT NOT NULL,
      purchase_month TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      payment_method TEXT NOT NULL DEFAULT '',
      subtotal_cents INTEGER NOT NULL DEFAULT 0,
      tax_cents INTEGER NOT NULL DEFAULT 0,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      total_cents INTEGER NOT NULL DEFAULT 0,
      item_count INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      image_filename TEXT,
      image_mime TEXT,
      extraction_source TEXT NOT NULL DEFAULT 'gemini',
      extraction_confidence REAL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS receipt_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      receipt_id INTEGER NOT NULL REFERENCES receipts(id) ON DELETE CASCADE,
      raw_name TEXT NOT NULL,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'other',
      quantity REAL NOT NULL DEFAULT 1,
      unit TEXT NOT NULL DEFAULT 'ea',
      unit_price_cents INTEGER NOT NULL DEFAULT 0,
      total_price_cents INTEGER NOT NULL DEFAULT 0,
      discount_cents INTEGER NOT NULL DEFAULT 0,
      is_organic INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS grocery_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_receipts_month ON receipts(purchase_month, purchase_date);
    CREATE INDEX IF NOT EXISTS idx_receipts_store ON receipts(normalized_store);
    CREATE INDEX IF NOT EXISTS idx_receipts_demo ON receipts(is_demo);
    CREATE INDEX IF NOT EXISTS idx_items_receipt ON receipt_items(receipt_id);
    CREATE INDEX IF NOT EXISTS idx_items_category ON receipt_items(category);
    CREATE INDEX IF NOT EXISTS idx_items_norm_name ON receipt_items(normalized_name);
  `);

  db.prepare(
    `INSERT OR IGNORE INTO grocery_settings (key, value) VALUES ('monthly_budget_cents', ?)`
  ).run(String(DEFAULT_MONTHLY_BUDGET_CENTS));

  db.prepare(
    `INSERT OR IGNORE INTO grocery_settings (key, value) VALUES ('doordash_budget_cents', ?)`
  ).run(String(DEFAULT_DOORDASH_BUDGET_CENTS));

  // Schema v3 migrations: purchase channel (grocery vs doordash), delivery/service/tip fees, Gmail dedupe
  const receiptCols = db
    .prepare("PRAGMA table_info(receipts)")
    .all() as Array<{ name: string }>;
  const hasCol = (name: string) => receiptCols.some((c) => c.name === name);
  if (!hasCol("channel")) {
    db.exec(
      "ALTER TABLE receipts ADD COLUMN channel TEXT NOT NULL DEFAULT 'grocery'"
    );
  }
  if (!hasCol("delivery_fee_cents")) {
    db.exec(
      "ALTER TABLE receipts ADD COLUMN delivery_fee_cents INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!hasCol("service_fee_cents")) {
    db.exec(
      "ALTER TABLE receipts ADD COLUMN service_fee_cents INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!hasCol("tip_cents")) {
    db.exec("ALTER TABLE receipts ADD COLUMN tip_cents INTEGER NOT NULL DEFAULT 0");
  }
  if (!hasCol("external_id")) {
    db.exec("ALTER TABLE receipts ADD COLUMN external_id TEXT");
  }
  if (!hasCol("is_travel")) {
    db.exec("ALTER TABLE receipts ADD COLUMN is_travel INTEGER NOT NULL DEFAULT 0");
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_receipts_channel_month ON receipts(channel, purchase_month, purchase_date);
    CREATE INDEX IF NOT EXISTS idx_receipts_channel_travel ON receipts(channel, is_travel, purchase_month);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_receipts_external_id ON receipts(external_id) WHERE external_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS gmail_sync_skipped (
      message_id TEXT PRIMARY KEY,
      reason TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Schema v2 migration: unify canonical store aliases (e.g., "Costco Wholesale" -> "Costco")
  const existingStores = db
    .prepare("SELECT id, store_name, normalized_store FROM receipts")
    .all() as Array<{
    id: number;
    store_name: string;
    normalized_store: string;
  }>;
  const updateStoreStmt = db.prepare(
    "UPDATE receipts SET store_name = ?, normalized_store = ?, updated_at = datetime('now') WHERE id = ?"
  );
  for (const row of existingStores) {
    const nextStore = canonicalizeStoreName(row.store_name);
    const nextNorm = normalizeStoreName(nextStore);
    if (nextStore !== row.store_name || nextNorm !== row.normalized_store) {
      updateStoreStmt.run(nextStore, nextNorm, row.id);
    }
  }
}

export function getGroceryDb(): DatabaseSync {
  if (globalThis.__controlTowerGroceryDb) {
    if (globalThis.__controlTowerGrocerySchemaVersion !== SCHEMA_VERSION) {
      ensureSchema(globalThis.__controlTowerGroceryDb);
      globalThis.__controlTowerGrocerySchemaVersion = SCHEMA_VERSION;
    }
    return globalThis.__controlTowerGroceryDb;
  }

  const dbPath = getGroceryDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  fs.mkdirSync(getReceiptsUploadDir(), { recursive: true });

  const db = new DatabaseSync(dbPath);
  ensureSchema(db);

  globalThis.__controlTowerGroceryDb = db;
  globalThis.__controlTowerGrocerySchemaVersion = SCHEMA_VERSION;
  return db;
}

export function getGrocerySetting(key: string): string | null {
  const db = getGroceryDb();
  const row = db
    .prepare("SELECT value FROM grocery_settings WHERE key = ?")
    .get(key) as { value: string } | undefined;
  return row ? row.value : null;
}

export function setGrocerySetting(key: string, value: string): void {
  const db = getGroceryDb();
  db.prepare(
    `INSERT INTO grocery_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}

export function deleteGrocerySetting(key: string): void {
  const db = getGroceryDb();
  db.prepare("DELETE FROM grocery_settings WHERE key = ?").run(key);
}

function deriveEncryptionKey(): Buffer {
  const secret =
    process.env.AUTH_SECRET?.trim() || "controltower-local-dev-grocery-key";
  return crypto.createHash("sha256").update(secret).digest();
}

export function setEncryptedGrocerySetting(key: string, payload: unknown): void {
  const encKey = deriveEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encKey, iv);
  const plaintext = JSON.stringify(payload);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  const envelope = `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
  setGrocerySetting(key, envelope);
}

export function getEncryptedGrocerySetting<T>(key: string): T | null {
  const raw = getGrocerySetting(key);
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  try {
    const encKey = deriveEncryptionKey();
    const iv = Buffer.from(parts[0], "base64url");
    const tag = Buffer.from(parts[1], "base64url");
    const ciphertext = Buffer.from(parts[2], "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", encKey, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(decrypted) as T;
  } catch {
    return null;
  }
}

export function getMonthlyBudgetCents(): number {
  const raw = getGrocerySetting("monthly_budget_cents");
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.round(parsed);
  }
  return DEFAULT_MONTHLY_BUDGET_CENTS;
}

export function getDoorDashBudgetCents(): number {
  const raw = getGrocerySetting("doordash_budget_cents");
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.round(parsed);
  }
  return DEFAULT_DOORDASH_BUDGET_CENTS;
}

export function getKnownGmailMessageIds(): Set<string> {
  const db = getGroceryDb();
  const known = new Set<string>();
  const imported = db
    .prepare(
      "SELECT external_id FROM receipts WHERE external_id LIKE 'gmail:%'"
    )
    .all() as Array<{ external_id: string }>;
  for (const row of imported) {
    known.add(row.external_id.slice("gmail:".length));
  }
  const skipped = db
    .prepare("SELECT message_id FROM gmail_sync_skipped")
    .all() as Array<{ message_id: string }>;
  for (const row of skipped) {
    known.add(row.message_id);
  }
  return known;
}

export function markGmailMessageSkipped(messageId: string, reason: string): void {
  const db = getGroceryDb();
  db.prepare(
    `INSERT OR IGNORE INTO gmail_sync_skipped (message_id, reason) VALUES (?, ?)`
  ).run(messageId, reason.slice(0, 200));
}

export function clearGmailSkippedCache(): number {
  const db = getGroceryDb();
  const res = db.prepare("DELETE FROM gmail_sync_skipped").run();
  return Number(res.changes);
}

interface ReceiptRow {
  id: number;
  channel?: string;
  store_name: string;
  normalized_store: string;
  store_location: string;
  purchase_date: string;
  purchase_month: string;
  currency: string;
  payment_method: string;
  subtotal_cents: number;
  tax_cents: number;
  delivery_fee_cents?: number;
  service_fee_cents?: number;
  tip_cents?: number;
  discount_cents: number;
  total_cents: number;
  item_count: number;
  notes: string;
  image_filename: string | null;
  image_mime: string | null;
  external_id?: string | null;
  extraction_source: string;
  extraction_confidence: number | null;
  is_travel?: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

interface ReceiptItemRow {
  id: number;
  receipt_id: number;
  raw_name: string;
  name: string;
  normalized_name: string;
  category: string;
  quantity: number;
  unit: string;
  unit_price_cents: number;
  total_price_cents: number;
  discount_cents: number;
  is_organic: number;
}

function mapItemRow(row: ReceiptItemRow): ReceiptItem {
  return {
    id: row.id,
    receiptId: row.receipt_id,
    rawName: row.raw_name,
    name: row.name,
    normalizedName: row.normalized_name,
    category: sanitizeCategory(row.category),
    quantity: row.quantity,
    unit: row.unit || "ea",
    unitPriceCents: row.unit_price_cents,
    totalPriceCents: row.total_price_cents,
    discountCents: row.discount_cents,
    isOrganic: row.is_organic === 1,
  };
}

function mapReceiptRow(row: ReceiptRow, items: ReceiptItem[]): GroceryReceipt {
  const source: GroceryReceipt["extractionSource"] =
    row.extraction_source === "manual" ||
    row.extraction_source === "demo" ||
    row.extraction_source === "gmail"
      ? row.extraction_source
      : "gemini";
  const channel: PurchaseChannel =
    row.channel === "doordash" ? "doordash" : "grocery";

  return {
    id: row.id,
    channel,
    storeName: row.store_name,
    normalizedStore: row.normalized_store,
    storeLocation: row.store_location,
    purchaseDate: row.purchase_date,
    purchaseMonth: row.purchase_month,
    currency: row.currency || "USD",
    paymentMethod: row.payment_method,
    subtotalCents: row.subtotal_cents,
    taxCents: row.tax_cents,
    deliveryFeeCents: row.delivery_fee_cents ?? 0,
    serviceFeeCents: row.service_fee_cents ?? 0,
    tipCents: row.tip_cents ?? 0,
    discountCents: row.discount_cents,
    totalCents: row.total_cents,
    itemCount: row.item_count,
    notes: row.notes,
    imageFilename: row.image_filename,
    imageMime: row.image_mime,
    externalId: row.external_id ?? null,
    extractionSource: source,
    extractionConfidence: row.extraction_confidence,
    isTravel: row.is_travel === 1,
    isDemo: row.is_demo === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items,
  };
}

function loadItemsForReceiptIds(
  db: DatabaseSync,
  ids: number[]
): Map<number, ReceiptItem[]> {
  const map = new Map<number, ReceiptItem[]>();
  if (ids.length === 0) return map;

  const placeholders = ids.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT * FROM receipt_items WHERE receipt_id IN (${placeholders}) ORDER BY id ASC`
    )
    .all(...ids) as unknown as ReceiptItemRow[];

  for (const row of rows) {
    const list = map.get(row.receipt_id) ?? [];
    list.push(mapItemRow(row));
    map.set(row.receipt_id, list);
  }
  return map;
}

export function listReceipts(options?: {
  channel?: PurchaseChannel;
  travel?: "only" | "exclude";
  month?: string;
  store?: string;
  category?: GroceryCategory;
  search?: string;
  limit?: number;
}): GroceryReceipt[] {
  const db = getGroceryDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

  if (options?.channel === "grocery" || options?.channel === "doordash") {
    clauses.push("r.channel = ?");
    params.push(options.channel);
  }
  if (options?.travel === "only") {
    clauses.push("r.is_travel = 1");
  } else if (options?.travel === "exclude") {
    clauses.push("r.is_travel = 0");
  }
  if (options?.month && /^\d{4}-\d{2}$/.test(options.month)) {
    clauses.push("r.purchase_month = ?");
    params.push(options.month);
  }
  if (options?.store) {
    clauses.push("r.normalized_store = ?");
    params.push(normalizeStoreName(options.store));
  }
  if (options?.category) {
    if (options.category === "other") {
      clauses.push(
        "(EXISTS (SELECT 1 FROM receipt_items ri WHERE ri.receipt_id = r.id AND ri.category = ?) OR NOT EXISTS (SELECT 1 FROM receipt_items ri2 WHERE ri2.receipt_id = r.id))"
      );
      params.push(options.category);
    } else {
      clauses.push(
        "EXISTS (SELECT 1 FROM receipt_items ri WHERE ri.receipt_id = r.id AND ri.category = ?)"
      );
      params.push(options.category);
    }
  }
  if (options?.search && options.search.trim()) {
    const like = `%${options.search.trim().toLowerCase()}%`;
    clauses.push(
      `(LOWER(r.store_name) LIKE ? OR LOWER(r.notes) LIKE ? OR EXISTS (SELECT 1 FROM receipt_items ri WHERE ri.receipt_id = r.id AND (LOWER(ri.name) LIKE ? OR LOWER(ri.raw_name) LIKE ?)))`
    );
    params.push(like, like, like, like);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const limitClause =
    options?.limit && options.limit > 0 ? `LIMIT ${Math.min(options.limit, 500)}` : "";

  const rows = db
    .prepare(
      `SELECT r.* FROM receipts r ${where} ORDER BY r.purchase_date DESC, r.id DESC ${limitClause}`
    )
    .all(...params) as unknown as ReceiptRow[];

  const itemsMap = loadItemsForReceiptIds(
    db,
    rows.map((r) => r.id)
  );
  return rows.map((row) => mapReceiptRow(row, itemsMap.get(row.id) ?? []));
}

export function getReceiptById(id: number): GroceryReceipt | null {
  const db = getGroceryDb();
  const row = db
    .prepare("SELECT * FROM receipts WHERE id = ?")
    .get(id) as unknown as ReceiptRow | undefined;
  if (!row) return null;
  const itemsMap = loadItemsForReceiptIds(db, [row.id]);
  return mapReceiptRow(row, itemsMap.get(row.id) ?? []);
}

export interface SaveReceiptPayload {
  channel?: PurchaseChannel;
  storeName: string;
  storeLocation?: string;
  purchaseDate: string; // YYYY-MM-DD
  currency?: string;
  paymentMethod?: string;
  subtotalCents?: number;
  taxCents?: number;
  deliveryFeeCents?: number;
  serviceFeeCents?: number;
  tipCents?: number;
  discountCents?: number;
  totalCents: number;
  notes?: string;
  imageFilename?: string | null;
  imageMime?: string | null;
  externalId?: string | null;
  extractionSource?: "gemini" | "manual" | "demo" | "gmail";
  extractionConfidence?: number | null;
  isTravel?: boolean;
  isDemo?: boolean;
  items: ReceiptItemInput[];
}

function validatePurchaseDate(raw: string): string {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  throw new Error("Purchase date must be in YYYY-MM-DD format");
}

function sanitizeCents(value: number | undefined, allowZero = true): number {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round(n);
  if (allowZero) return Math.max(0, rounded);
  return Math.max(1, rounded);
}

export function createReceipt(payload: SaveReceiptPayload): GroceryReceipt {
  const db = getGroceryDb();
  const storeName = canonicalizeStoreName(payload.storeName);
  if (!storeName) {
    throw new Error("Store name is required");
  }
  const purchaseDate = validatePurchaseDate(payload.purchaseDate);
  const purchaseMonth = purchaseDate.slice(0, 7);
  const normalizedStore = normalizeStoreName(storeName);

  const sanitizedItems = (payload.items ?? [])
    .filter((item) => item && (item.name?.trim() || item.rawName?.trim()))
    .map((item) => {
      const name = (item.name || item.rawName).trim();
      const rawName = (item.rawName || item.name).trim();
      const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
      const totalPriceCents = sanitizeCents(item.totalPriceCents);
      const unitPriceCents =
        item.unitPriceCents !== undefined && Number.isFinite(item.unitPriceCents)
          ? Math.max(0, Math.round(item.unitPriceCents))
          : Math.round(totalPriceCents / qty);
      return {
        rawName,
        name,
        normalizedName: normalizeItemName(name),
        category: sanitizeCategory(item.category),
        quantity: Number(qty.toFixed(3)),
        unit: (item.unit || "ea").trim().slice(0, 16) || "ea",
        unitPriceCents,
        totalPriceCents,
        discountCents: sanitizeCents(item.discountCents),
        isOrganic: Boolean(item.isOrganic),
      };
    });

  const itemsSum = sanitizedItems.reduce((acc, i) => acc + i.totalPriceCents, 0);
  const channel: PurchaseChannel =
    payload.channel === "doordash" ? "doordash" : "grocery";
  const taxCents = sanitizeCents(payload.taxCents);
  const deliveryFeeCents = sanitizeCents(payload.deliveryFeeCents);
  const serviceFeeCents = sanitizeCents(payload.serviceFeeCents);
  const tipCents = sanitizeCents(payload.tipCents);
  const discountCents = sanitizeCents(payload.discountCents);
  const subtotalCents =
    payload.subtotalCents !== undefined
      ? sanitizeCents(payload.subtotalCents)
      : itemsSum;
  const totalCents =
    payload.totalCents > 0
      ? sanitizeCents(payload.totalCents)
      : Math.max(
          0,
          subtotalCents +
            taxCents +
            deliveryFeeCents +
            serviceFeeCents +
            tipCents -
            discountCents
        );

  if (totalCents <= 0) {
    throw new Error("Receipt total must be greater than $0.00");
  }

  db.exec("BEGIN");
  try {
    const res = db
      .prepare(
        `INSERT INTO receipts (
          channel, store_name, normalized_store, store_location, purchase_date, purchase_month,
          currency, payment_method, subtotal_cents, tax_cents, delivery_fee_cents,
          service_fee_cents, tip_cents, discount_cents, total_cents,
          item_count, notes, image_filename, image_mime, external_id, extraction_source,
          extraction_confidence, is_travel, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        channel,
        storeName,
        normalizedStore,
        (payload.storeLocation ?? "").trim(),
        purchaseDate,
        purchaseMonth,
        (payload.currency ?? "USD").trim().toUpperCase() || "USD",
        (payload.paymentMethod ?? "").trim(),
        subtotalCents,
        taxCents,
        deliveryFeeCents,
        serviceFeeCents,
        tipCents,
        discountCents,
        totalCents,
        sanitizedItems.length,
        (payload.notes ?? "").trim(),
        payload.imageFilename ?? null,
        payload.imageMime ?? null,
        payload.externalId ?? null,
        payload.extractionSource ?? "gemini",
        payload.extractionConfidence ?? null,
        payload.isTravel ? 1 : 0,
        payload.isDemo ? 1 : 0
      );

    const receiptId = Number(res.lastInsertRowid);
    const insertItem = db.prepare(
      `INSERT INTO receipt_items (
        receipt_id, raw_name, name, normalized_name, category,
        quantity, unit, unit_price_cents, total_price_cents, discount_cents, is_organic
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const item of sanitizedItems) {
      insertItem.run(
        receiptId,
        item.rawName,
        item.name,
        item.normalizedName,
        item.category,
        item.quantity,
        item.unit,
        item.unitPriceCents,
        item.totalPriceCents,
        item.discountCents,
        item.isOrganic ? 1 : 0
      );
    }

    db.exec("COMMIT");
    return getReceiptById(receiptId)!;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function createReceiptsBatch(
  payloads: SaveReceiptPayload[]
): GroceryReceipt[] {
  if (!Array.isArray(payloads) || payloads.length === 0) {
    throw new Error("At least one receipt is required to commit a batch");
  }
  const createdIds: number[] = [];
  const db = getGroceryDb();

  // Validate all payloads up front before starting transaction
  const prepared = payloads.map((payload, idx) => {
    const storeName = canonicalizeStoreName(payload.storeName ?? "");
    if (!storeName) {
      throw new Error(`Receipt #${idx + 1}: Store name is required`);
    }
    const purchaseDate = validatePurchaseDate(payload.purchaseDate);
    const purchaseMonth = purchaseDate.slice(0, 7);
    const normalizedStore = normalizeStoreName(storeName);

    const sanitizedItems = (payload.items ?? [])
      .filter((item) => item && (item.name?.trim() || item.rawName?.trim()))
      .map((item) => {
        const name = (item.name || item.rawName).trim();
        const rawName = (item.rawName || item.name).trim();
        const qty =
          Number.isFinite(item.quantity) && item.quantity > 0
            ? item.quantity
            : 1;
        const totalPriceCents = sanitizeCents(item.totalPriceCents);
        const unitPriceCents =
          item.unitPriceCents !== undefined &&
          Number.isFinite(item.unitPriceCents)
            ? Math.max(0, Math.round(item.unitPriceCents))
            : Math.round(totalPriceCents / qty);
        return {
          rawName,
          name,
          normalizedName: normalizeItemName(name),
          category: sanitizeCategory(item.category),
          quantity: Number(qty.toFixed(3)),
          unit: (item.unit || "ea").trim().slice(0, 16) || "ea",
          unitPriceCents,
          totalPriceCents,
          discountCents: sanitizeCents(item.discountCents),
          isOrganic: Boolean(item.isOrganic),
        };
      });

    const itemsSum = sanitizedItems.reduce((acc, i) => acc + i.totalPriceCents, 0);
    const channel: PurchaseChannel =
      payload.channel === "doordash" ? "doordash" : "grocery";
    const taxCents = sanitizeCents(payload.taxCents);
    const deliveryFeeCents = sanitizeCents(payload.deliveryFeeCents);
    const serviceFeeCents = sanitizeCents(payload.serviceFeeCents);
    const tipCents = sanitizeCents(payload.tipCents);
    const discountCents = sanitizeCents(payload.discountCents);
    const subtotalCents =
      payload.subtotalCents !== undefined
        ? sanitizeCents(payload.subtotalCents)
        : itemsSum;
    const totalCents =
      payload.totalCents > 0
        ? sanitizeCents(payload.totalCents)
        : Math.max(
            0,
            subtotalCents +
              taxCents +
              deliveryFeeCents +
              serviceFeeCents +
              tipCents -
              discountCents
          );

    if (totalCents <= 0) {
      throw new Error(
        `Receipt #${idx + 1} (${storeName}): Receipt total must be greater than $0.00`
      );
    }

    return {
      channel,
      storeName,
      normalizedStore,
      storeLocation: (payload.storeLocation ?? "").trim(),
      purchaseDate,
      purchaseMonth,
      currency: (payload.currency ?? "USD").trim().toUpperCase() || "USD",
      paymentMethod: (payload.paymentMethod ?? "").trim(),
      subtotalCents,
      taxCents,
      deliveryFeeCents,
      serviceFeeCents,
      tipCents,
      discountCents,
      totalCents,
      notes: (payload.notes ?? "").trim(),
      imageFilename: payload.imageFilename ?? null,
      imageMime: payload.imageMime ?? null,
      externalId: payload.externalId ?? null,
      extractionSource: payload.extractionSource ?? "gemini",
      extractionConfidence: payload.extractionConfidence ?? null,
      isTravel: payload.isTravel ? 1 : 0,
      isDemo: payload.isDemo ? 1 : 0,
      sanitizedItems,
    };
  });

  db.exec("BEGIN");
  try {
    const insertReceipt = db.prepare(
      `INSERT INTO receipts (
        channel, store_name, normalized_store, store_location, purchase_date, purchase_month,
        currency, payment_method, subtotal_cents, tax_cents, delivery_fee_cents,
        service_fee_cents, tip_cents, discount_cents, total_cents,
        item_count, notes, image_filename, image_mime, external_id, extraction_source,
        extraction_confidence, is_travel, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertItem = db.prepare(
      `INSERT INTO receipt_items (
        receipt_id, raw_name, name, normalized_name, category,
        quantity, unit, unit_price_cents, total_price_cents, discount_cents, is_organic
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const p of prepared) {
      const res = insertReceipt.run(
        p.channel,
        p.storeName,
        p.normalizedStore,
        p.storeLocation,
        p.purchaseDate,
        p.purchaseMonth,
        p.currency,
        p.paymentMethod,
        p.subtotalCents,
        p.taxCents,
        p.deliveryFeeCents,
        p.serviceFeeCents,
        p.tipCents,
        p.discountCents,
        p.totalCents,
        p.sanitizedItems.length,
        p.notes,
        p.imageFilename,
        p.imageMime,
        p.externalId,
        p.extractionSource,
        p.extractionConfidence,
        p.isTravel,
        p.isDemo
      );
      const receiptId = Number(res.lastInsertRowid);
      createdIds.push(receiptId);

      for (const item of p.sanitizedItems) {
        insertItem.run(
          receiptId,
          item.rawName,
          item.name,
          item.normalizedName,
          item.category,
          item.quantity,
          item.unit,
          item.unitPriceCents,
          item.totalPriceCents,
          item.discountCents,
          item.isOrganic ? 1 : 0
        );
      }
    }

    db.exec("COMMIT");
    return createdIds
      .map((id) => getReceiptById(id))
      .filter((r): r is GroceryReceipt => Boolean(r));
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function updateReceipt(
  id: number,
  payload: Partial<SaveReceiptPayload>
): GroceryReceipt | null {
  const existing = getReceiptById(id);
  if (!existing) return null;

  const db = getGroceryDb();
  const storeName =
    payload.storeName !== undefined
      ? canonicalizeStoreName(payload.storeName)
      : existing.storeName;
  if (!storeName) throw new Error("Store name is required");

  const purchaseDate =
    payload.purchaseDate !== undefined
      ? validatePurchaseDate(payload.purchaseDate)
      : existing.purchaseDate;
  const purchaseMonth = purchaseDate.slice(0, 7);
  const normalizedStore = normalizeStoreName(storeName);

  const nextItems = payload.items ?? existing.items;
  const sanitizedItems = nextItems
    .filter((item) => item && (item.name?.trim() || item.rawName?.trim()))
    .map((item) => {
      const name = (item.name || item.rawName).trim();
      const rawName = (item.rawName || item.name).trim();
      const qty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
      const totalPriceCents = sanitizeCents(item.totalPriceCents);
      const unitPriceCents =
        item.unitPriceCents !== undefined && Number.isFinite(item.unitPriceCents)
          ? Math.max(0, Math.round(item.unitPriceCents))
          : Math.round(totalPriceCents / qty);
      return {
        rawName,
        name,
        normalizedName: normalizeItemName(name),
        category: sanitizeCategory(item.category),
        quantity: Number(qty.toFixed(3)),
        unit: (item.unit || "ea").trim().slice(0, 16) || "ea",
        unitPriceCents,
        totalPriceCents,
        discountCents: sanitizeCents(item.discountCents),
        isOrganic: Boolean(item.isOrganic),
      };
    });

  const channel: PurchaseChannel =
    payload.channel !== undefined
      ? payload.channel === "doordash"
        ? "doordash"
        : "grocery"
      : existing.channel;
  const taxCents =
    payload.taxCents !== undefined ? sanitizeCents(payload.taxCents) : existing.taxCents;
  const deliveryFeeCents =
    payload.deliveryFeeCents !== undefined
      ? sanitizeCents(payload.deliveryFeeCents)
      : existing.deliveryFeeCents;
  const serviceFeeCents =
    payload.serviceFeeCents !== undefined
      ? sanitizeCents(payload.serviceFeeCents)
      : existing.serviceFeeCents;
  const tipCents =
    payload.tipCents !== undefined ? sanitizeCents(payload.tipCents) : existing.tipCents;
  const discountCents =
    payload.discountCents !== undefined
      ? sanitizeCents(payload.discountCents)
      : existing.discountCents;
  const subtotalCents =
    payload.subtotalCents !== undefined
      ? sanitizeCents(payload.subtotalCents)
      : sanitizedItems.reduce((acc, i) => acc + i.totalPriceCents, 0);
  const totalCents =
    payload.totalCents !== undefined
      ? sanitizeCents(payload.totalCents)
      : existing.totalCents;

  if (totalCents <= 0) {
    throw new Error("Receipt total must be greater than $0.00");
  }

  const isTravel =
    payload.isTravel !== undefined
      ? payload.isTravel
        ? 1
        : 0
      : existing.isTravel
        ? 1
        : 0;

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE receipts
       SET channel = ?,
           store_name = ?,
           normalized_store = ?,
           store_location = ?,
           purchase_date = ?,
           purchase_month = ?,
           payment_method = ?,
           subtotal_cents = ?,
           tax_cents = ?,
           delivery_fee_cents = ?,
           service_fee_cents = ?,
           tip_cents = ?,
           discount_cents = ?,
           total_cents = ?,
           item_count = ?,
           notes = ?,
           is_travel = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      channel,
      storeName,
      normalizedStore,
      payload.storeLocation !== undefined
        ? payload.storeLocation.trim()
        : existing.storeLocation,
      purchaseDate,
      purchaseMonth,
      payload.paymentMethod !== undefined
        ? payload.paymentMethod.trim()
        : existing.paymentMethod,
      subtotalCents,
      taxCents,
      deliveryFeeCents,
      serviceFeeCents,
      tipCents,
      discountCents,
      totalCents,
      sanitizedItems.length,
      payload.notes !== undefined ? payload.notes.trim() : existing.notes,
      isTravel,
      id
    );

    if (payload.items !== undefined) {
      db.prepare("DELETE FROM receipt_items WHERE receipt_id = ?").run(id);
      const insertItem = db.prepare(
        `INSERT INTO receipt_items (
          receipt_id, raw_name, name, normalized_name, category,
          quantity, unit, unit_price_cents, total_price_cents, discount_cents, is_organic
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const item of sanitizedItems) {
        insertItem.run(
          id,
          item.rawName,
          item.name,
          item.normalizedName,
          item.category,
          item.quantity,
          item.unit,
          item.unitPriceCents,
          item.totalPriceCents,
          item.discountCents,
          item.isOrganic ? 1 : 0
        );
      }
    }

    db.exec("COMMIT");
    return getReceiptById(id);
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export function deleteReceipt(id: number): boolean {
  const existing = getReceiptById(id);
  if (!existing) return false;

  const db = getGroceryDb();
  const res = db.prepare("DELETE FROM receipts WHERE id = ?").run(id);

  // Only remove the uploaded image from disk when no other receipt shares it
  // (e.g., multiple receipts extracted from the same multi-receipt photo)
  if (existing.imageFilename) {
    const remainingRefs = db
      .prepare("SELECT COUNT(*) as cnt FROM receipts WHERE image_filename = ?")
      .get(existing.imageFilename) as { cnt: number };
    if (remainingRefs.cnt === 0) {
      const safeName = path.basename(existing.imageFilename);
      const fullPath = path.join(getReceiptsUploadDir(), safeName);
      fs.rmSync(fullPath, { force: true });
    }
  }

  return Number(res.changes) > 0;
}

export function clearDemoReceipts(): number {
  const db = getGroceryDb();
  const res = db.prepare("DELETE FROM receipts WHERE is_demo = 1").run();
  return Number(res.changes);
}

export function countDemoReceipts(): number {
  const db = getGroceryDb();
  const row = db
    .prepare("SELECT COUNT(*) as cnt FROM receipts WHERE is_demo = 1")
    .get() as { cnt: number };
  return row.cnt;
}
