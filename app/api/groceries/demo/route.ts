import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import { clearDemoReceipts } from "@/lib/groceries/db";
import { seedDemoGroceryData } from "@/lib/groceries/demo-data";

export async function POST(request: NextRequest) {
  void request.url;
  try {
    const seededCount = seedDemoGroceryData();
    const overview = buildGroceryAnalyticsOverview();
    return NextResponse.json(
      { seededCount, overview },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load demo data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  void request.url;
  try {
    const clearedCount = clearDemoReceipts();
    const overview = buildGroceryAnalyticsOverview();
    return NextResponse.json(
      { clearedCount, overview },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to clear demo data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
