import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import {
  createReceipt,
  createReceiptsBatch,
  listReceipts,
  sanitizeCategory,
  type SaveReceiptPayload,
} from "@/lib/groceries/db";

export async function GET(request: NextRequest) {
  try {
    const channelParam = request.nextUrl.searchParams.get("channel") || undefined;
    const channel =
      channelParam === "grocery" || channelParam === "doordash"
        ? channelParam
        : undefined;
    const travelParam = request.nextUrl.searchParams.get("travel") || undefined;
    const travel =
      travelParam === "only" || travelParam === "exclude"
        ? travelParam
        : undefined;
    const month = request.nextUrl.searchParams.get("month") || undefined;
    const store = request.nextUrl.searchParams.get("store") || undefined;
    const categoryParam =
      request.nextUrl.searchParams.get("category") || undefined;
    const search = request.nextUrl.searchParams.get("q") || undefined;
    const limitParam = Number(
      request.nextUrl.searchParams.get("limit") ?? "120"
    );
    const limit = Number.isFinite(limitParam)
      ? Math.min(Math.max(limitParam, 1), 500)
      : 120;

    const receipts = listReceipts({
      channel,
      travel,
      month,
      store,
      category:
        categoryParam && categoryParam !== "all"
          ? sanitizeCategory(categoryParam)
          : undefined,
      search,
      limit,
    });

    return NextResponse.json(
      { receipts, total: receipts.length },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load receipts";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as
      | SaveReceiptPayload
      | { receipts: SaveReceiptPayload[] };

    if ("receipts" in body && Array.isArray(body.receipts)) {
      const created = createReceiptsBatch(body.receipts);
      const overview = buildGroceryAnalyticsOverview();
      return NextResponse.json(
        { receipts: created, receipt: created[0] ?? null, overview },
        { status: 201, headers: { "Cache-Control": "no-store" } }
      );
    }

    const receipt = createReceipt(body as SaveReceiptPayload);
    const overview = buildGroceryAnalyticsOverview();
    return NextResponse.json(
      { receipt, receipts: [receipt], overview },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to save receipt";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
