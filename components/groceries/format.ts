import { CATEGORY_META, type GroceryReceipt } from "@/lib/groceries/types";

export function formatDollars(cents: number): string {
  const abs = Math.abs(cents) / 100;
  const formatted = abs.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return cents < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatWholeDollars(cents: number): string {
  const abs = Math.round(Math.abs(cents) / 100);
  const formatted = abs.toLocaleString("en-US");
  return cents < 0 ? `-$${formatted}` : `$${formatted}`;
}

export function formatSignedDollars(cents: number): string {
  if (cents === 0) return "$0.00";
  const prefix = cents > 0 ? "+" : "-";
  const abs = (Math.abs(cents) / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${prefix}$${abs}`;
}

export function buildReceiptsCsv(receipts: GroceryReceipt[]): string {
  const headers = [
    "Receipt ID",
    "Purchase Date",
    "Store",
    "Location",
    "Payment Method",
    "Item Name",
    "Raw Receipt Text",
    "Category",
    "Quantity",
    "Unit",
    "Unit Price",
    "Item Total",
    "Organic",
    "Receipt Subtotal",
    "Receipt Tax",
    "Receipt Discount",
    "Receipt Total",
    "Notes",
  ];

  const escape = (val: string | number | boolean): string => {
    const str = String(val ?? "");
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows: string[] = [headers.map(escape).join(",")];
  for (const r of receipts) {
    if (r.items.length === 0) {
      rows.push(
        [
          r.id,
          r.purchaseDate,
          r.storeName,
          r.storeLocation,
          r.paymentMethod,
          "(No itemized rows)",
          "",
          "Other",
          1,
          "ea",
          (r.totalCents / 100).toFixed(2),
          (r.totalCents / 100).toFixed(2),
          false,
          (r.subtotalCents / 100).toFixed(2),
          (r.taxCents / 100).toFixed(2),
          (r.discountCents / 100).toFixed(2),
          (r.totalCents / 100).toFixed(2),
          r.notes,
        ]
          .map(escape)
          .join(",")
      );
      continue;
    }

    for (const item of r.items) {
      rows.push(
        [
          r.id,
          r.purchaseDate,
          r.storeName,
          r.storeLocation,
          r.paymentMethod,
          item.name,
          item.rawName,
          CATEGORY_META[item.category].label,
          item.quantity,
          item.unit,
          (item.unitPriceCents / 100).toFixed(2),
          (item.totalPriceCents / 100).toFixed(2),
          item.isOrganic,
          (r.subtotalCents / 100).toFixed(2),
          (r.taxCents / 100).toFixed(2),
          (r.discountCents / 100).toFixed(2),
          (r.totalCents / 100).toFixed(2),
          r.notes,
        ]
          .map(escape)
          .join(",")
      );
    }
  }
  return rows.join("\n");
}
