import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import {
  deleteReceipt,
  getReceiptById,
  updateReceipt,
  type SaveReceiptPayload,
} from "@/lib/groceries/db";

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  void request.url;
  const { id } = await context.params;
  const numericId = parseId(id);
  if (!numericId) {
    return NextResponse.json({ error: "Invalid receipt ID" }, { status: 400 });
  }
  const receipt = getReceiptById(numericId);
  if (!receipt) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }
  return NextResponse.json(
    { receipt },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = parseId(id);
  if (!numericId) {
    return NextResponse.json({ error: "Invalid receipt ID" }, { status: 400 });
  }
  try {
    const body = (await request.json()) as Partial<SaveReceiptPayload>;
    const updated = updateReceipt(numericId, body);
    if (!updated) {
      return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
    }
    const overview = buildGroceryAnalyticsOverview();
    return NextResponse.json(
      { receipt: updated, overview },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update receipt";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  void request.url;
  const { id } = await context.params;
  const numericId = parseId(id);
  if (!numericId) {
    return NextResponse.json({ error: "Invalid receipt ID" }, { status: 400 });
  }
  const deleted = deleteReceipt(numericId);
  if (!deleted) {
    return NextResponse.json({ error: "Receipt not found" }, { status: 404 });
  }
  const overview = buildGroceryAnalyticsOverview();
  return NextResponse.json(
    { deleted: true, overview },
    { headers: { "Cache-Control": "no-store" } }
  );
}
