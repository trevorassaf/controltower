import { NextRequest, NextResponse } from "next/server";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import {
  getDoorDashBudgetCents,
  getMonthlyBudgetCents,
  setGrocerySetting,
} from "@/lib/groceries/db";

export async function GET(request: NextRequest) {
  void request.url;
  return NextResponse.json(
    {
      monthlyBudgetCents: getMonthlyBudgetCents(),
      doordashBudgetCents: getDoorDashBudgetCents(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      monthlyBudgetDollars?: number;
      monthlyBudgetCents?: number;
      doordashBudgetDollars?: number;
      doordashBudgetCents?: number;
    };

    let updatedAny = false;

    if (
      typeof body.monthlyBudgetCents === "number" ||
      typeof body.monthlyBudgetDollars === "number"
    ) {
      const cents =
        typeof body.monthlyBudgetCents === "number" &&
        Number.isFinite(body.monthlyBudgetCents)
          ? Math.round(body.monthlyBudgetCents)
          : Math.round(Number(body.monthlyBudgetDollars) * 100);
      if (!Number.isFinite(cents) || cents < 5000 || cents > 10_000_000) {
        return NextResponse.json(
          { error: "Grocery monthly budget must be between $50 and $100,000." },
          { status: 400 }
        );
      }
      setGrocerySetting("monthly_budget_cents", String(cents));
      updatedAny = true;
    }

    if (
      typeof body.doordashBudgetCents === "number" ||
      typeof body.doordashBudgetDollars === "number"
    ) {
      const cents =
        typeof body.doordashBudgetCents === "number" &&
        Number.isFinite(body.doordashBudgetCents)
          ? Math.round(body.doordashBudgetCents)
          : Math.round(Number(body.doordashBudgetDollars) * 100);
      if (!Number.isFinite(cents) || cents < 2500 || cents > 10_000_000) {
        return NextResponse.json(
          { error: "DoorDash monthly budget must be between $25 and $100,000." },
          { status: 400 }
        );
      }
      setGrocerySetting("doordash_budget_cents", String(cents));
      updatedAny = true;
    }

    if (!updatedAny) {
      return NextResponse.json(
        { error: "Provide a valid budget amount to update." },
        { status: 400 }
      );
    }

    const overview = buildGroceryAnalyticsOverview();
    return NextResponse.json(
      {
        monthlyBudgetCents: getMonthlyBudgetCents(),
        doordashBudgetCents: getDoorDashBudgetCents(),
        overview,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update settings";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
