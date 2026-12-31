import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";

export async function GET(request: NextRequest) {
  // Touch request URL so Cache Components treats this as request-time dynamic
  void request.url;
  try {
    const overview = buildGroceryAnalyticsOverview();
    return NextResponse.json(overview, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load grocery analytics";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
