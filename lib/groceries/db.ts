import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  GROCERY_CATEGORIES,
  type GroceryCategory,
  type GroceryReceipt,
  type ReceiptItem,
  type ReceiptItemInput,
} from "./types";

export const DEFAULT_MONTHLY_BUDGET_CENTS = 210_000; // $2,100.00
export const DEFAULT_GROCERY_TIMEZONE =
  process.env.GROCERY_TIMEZONE?.trim() ||
  process.env.VOCAB_TIMEZONE?.trim() ||
  "America/Los_Angeles";

const SCHEMA_VERSION = 2;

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

export function getMonthlyBudgetCents(): number {
  const raw = getGrocerySetting("monthly_budget_cents");
  const parsed = raw ? Number(raw) : NaN;
  if (Number.isFinite(parsed) && parsed > 0) {
    return Math.round(parsed);
  }
  return DEFAULT_MONTHLY_BUDGET_CENTS;
}

interface ReceiptRow {
  id: number;
  store_name: string;
  normalized_store: string;
  store_location: string;
  purchase_date: string;
  purchase_month: string;
  currency: string;
  payment_method: string;
  subtotal_cents: number;
  tax_cents: number;
  discount_cents: number;
  total_cents: number;
  item_count: number;
  notes: string;
  image_filename: string | null;
  image_mime: string | null;
  extraction_source: string;
  extraction_confidence: number | null;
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
    row.extraction_source === "manual" || row.extraction_source === "demo"
      ? row.extraction_source
      : "gemini";

  return {
    id: row.id,
    storeName: row.store_name,
    normalizedStore: row.normalized_store,
    storeLocation: row.store_location,
    purchaseDate: row.purchase_date,
    purchaseMonth: row.purchase_month,
    currency: row.currency || "USD",
    paymentMethod: row.payment_method,
    subtotalCents: row.subtotal_cents,
    taxCents: row.tax_cents,
    discountCents: row.discount_cents,
    totalCents: row.total_cents,
    itemCount: row.item_count,
    notes: row.notes,
    imageFilename: row.image_filename,
    imageMime: row.image_mime,
    extractionSource: source,
    extractionConfidence: row.extraction_confidence,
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
  month?: string;
  store?: string;
  category?: GroceryCategory;
  search?: string;
  limit?: number;
}): GroceryReceipt[] {
  const db = getGroceryDb();
  const clauses: string[] = [];
  const params: Array<string | number> = [];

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
  storeName: string;
  storeLocation?: string;
  purchaseDate: string; // YYYY-MM-DD
  currency?: string;
  paymentMethod?: string;
  subtotalCents?: number;
  taxCents?: number;
  discountCents?: number;
  totalCents: number;
  notes?: string;
  imageFilename?: string | null;
  imageMime?: string | null;
  extractionSource?: "gemini" | "manual" | "demo";
  extractionConfidence?: number | null;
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
  const taxCents = sanitizeCents(payload.taxCents);
  const discountCents = sanitizeCents(payload.discountCents);
  const subtotalCents =
    payload.subtotalCents !== undefined
      ? sanitizeCents(payload.subtotalCents)
      : itemsSum;
  const totalCents =
    payload.totalCents > 0
      ? sanitizeCents(payload.totalCents)
      : Math.max(0, subtotalCents + taxCents - discountCents);

  if (totalCents <= 0) {
    throw new Error("Receipt total must be greater than $0.00");
  }

  db.exec("BEGIN");
  try {
    const res = db
      .prepare(
        `INSERT INTO receipts (
          store_name, normalized_store, store_location, purchase_date, purchase_month,
          currency, payment_method, subtotal_cents, tax_cents, discount_cents, total_cents,
          item_count, notes, image_filename, image_mime, extraction_source,
          extraction_confidence, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        storeName,
        normalizedStore,
        (payload.storeLocation ?? "").trim(),
        purchaseDate,
        purchaseMonth,
        (payload.currency ?? "USD").trim().toUpperCase() || "USD",
        (payload.paymentMethod ?? "").trim(),
        subtotalCents,
        taxCents,
        discountCents,
        totalCents,
        sanitizedItems.length,
        (payload.notes ?? "").trim(),
        payload.imageFilename ?? null,
        payload.imageMime ?? null,
        payload.extractionSource ?? "gemini",
        payload.extractionConfidence ?? null,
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
    const taxCents = sanitizeCents(payload.taxCents);
    const discountCents = sanitizeCents(payload.discountCents);
    const subtotalCents =
      payload.subtotalCents !== undefined
        ? sanitizeCents(payload.subtotalCents)
        : itemsSum;
    const totalCents =
      payload.totalCents > 0
        ? sanitizeCents(payload.totalCents)
        : Math.max(0, subtotalCents + taxCents - discountCents);

    if (totalCents <= 0) {
      throw new Error(
        `Receipt #${idx + 1} (${storeName}): Receipt total must be greater than $0.00`
      );
    }

    return {
      storeName,
      normalizedStore,
      storeLocation: (payload.storeLocation ?? "").trim(),
      purchaseDate,
      purchaseMonth,
      currency: (payload.currency ?? "USD").trim().toUpperCase() || "USD",
      paymentMethod: (payload.paymentMethod ?? "").trim(),
      subtotalCents,
      taxCents,
      discountCents,
      totalCents,
      notes: (payload.notes ?? "").trim(),
      imageFilename: payload.imageFilename ?? null,
      imageMime: payload.imageMime ?? null,
      extractionSource: payload.extractionSource ?? "gemini",
      extractionConfidence: payload.extractionConfidence ?? null,
      isDemo: payload.isDemo ? 1 : 0,
      sanitizedItems,
    };
  });

  db.exec("BEGIN");
  try {
    const insertReceipt = db.prepare(
      `INSERT INTO receipts (
        store_name, normalized_store, store_location, purchase_date, purchase_month,
        currency, payment_method, subtotal_cents, tax_cents, discount_cents, total_cents,
        item_count, notes, image_filename, image_mime, extraction_source,
        extraction_confidence, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    const insertItem = db.prepare(
      `INSERT INTO receipt_items (
        receipt_id, raw_name, name, normalized_name, category,
        quantity, unit, unit_price_cents, total_price_cents, discount_cents, is_organic
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    for (const p of prepared) {
      const res = insertReceipt.run(
        p.storeName,
        p.normalizedStore,
        p.storeLocation,
        p.purchaseDate,
        p.purchaseMonth,
        p.currency,
        p.paymentMethod,
        p.subtotalCents,
        p.taxCents,
        p.discountCents,
        p.totalCents,
        p.sanitizedItems.length,
        p.notes,
        p.imageFilename,
        p.imageMime,
        p.extractionSource,
        p.extractionConfidence,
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

  const taxCents =
    payload.taxCents !== undefined ? sanitizeCents(payload.taxCents) : existing.taxCents;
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

  db.exec("BEGIN");
  try {
    db.prepare(
      `UPDATE receipts
       SET store_name = ?,
           normalized_store = ?,
           store_location = ?,
           purchase_date = ?,
           purchase_month = ?,
           payment_method = ?,
           subtotal_cents = ?,
           tax_cents = ?,
           discount_cents = ?,
           total_cents = ?,
           item_count = ?,
           notes = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(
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
      discountCents,
      totalCents,
      sanitizedItems.length,
      payload.notes !== undefined ? payload.notes.trim() : existing.notes,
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
