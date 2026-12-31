import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import {
  getMonthlyBudgetCents,
  setGrocerySetting,
} from "@/lib/groceries/db";

export async function GET(request: NextRequest) {
  void request.url;
  return NextResponse.json(
    { monthlyBudgetCents: getMonthlyBudgetCents() },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as { monthlyBudgetDollars?: number; monthlyBudgetCents?: number };
    let cents: number;
    if (typeof body.monthlyBudgetCents === "number" && Number.isFinite(body.monthlyBudgetCents)) {
      cents = Math.round(body.monthlyBudgetCents);
    } else if (typeof body.monthlyBudgetDollars === "number" && Number.isFinite(body.monthlyBudgetDollars)) {
      cents = Math.round(body.monthlyBudgetDollars * 100);
    } else {
      return NextResponse.json(
        { error: "Provide a valid monthly budget amount." },
        { status: 400 }
      );
    }

    if (cents < 5000 || cents > 10_000_000) {
      return NextResponse.json(
        { error: "Monthly budget must be between $50 and $100,000." },
        { status: 400 }
      );
    }

    setGrocerySetting("monthly_budget_cents", String(cents));
    const overview = buildGroceryAnalyticsOverview();
    return NextResponse.json(
      { monthlyBudgetCents: cents, overview },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update settings";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
