import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import {
  clearGmailTokens,
  getGmailConnectionStatus,
  syncDoorDashFromGmail,
} from "@/lib/groceries/doordash-gmail";

export async function GET(request: NextRequest) {
  void request.url;
  return NextResponse.json(
    { gmailSync: getGmailConnectionStatus() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      daysBack?: number;
      maxMessages?: number;
      rescanSkipped?: boolean;
      mode?: "manual" | "poll";
    };

    const mode = body.mode === "poll" ? "poll" : "manual";
    const result = await syncDoorDashFromGmail({
      daysBack: body.daysBack ?? (mode === "poll" ? 7 : 120),
      maxMessages: body.maxMessages ?? (mode === "poll" ? 20 : 80),
      rescanSkipped: Boolean(body.rescanSkipped),
      mode,
    });

    const changed = result.importedCount > 0;
    const overview =
      mode === "manual" || changed ? buildGroceryAnalyticsOverview() : null;

    return NextResponse.json(
      {
        result,
        changed,
        gmailSync: getGmailConnectionStatus(),
        overview,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sync DoorDash from Gmail";
    const isAuthError = /permission denied|expired|reconnect|not connected/i.test(
      message
    );
    return NextResponse.json(
      { error: message, authError: isAuthError },
      { status: isAuthError ? 401 : 400 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  void request.url;
  clearGmailTokens();
  const overview = buildGroceryAnalyticsOverview();
  return NextResponse.json(
    { disconnected: true, overview },
    { headers: { "Cache-Control": "no-store" } }
  );
}
