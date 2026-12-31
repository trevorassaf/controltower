import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthLoadingScreen } from "@/components/auth/AuthLoadingScreen";
import { GroceryWorkspace } from "@/components/groceries/GroceryWorkspace";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import { getServerSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "PROVISIONS // GROCERY OPS — CONTROL TOWER",
  description:
    "Receipt OCR ingestion, SQLite grocery ledger, $2,100 monthly budget telemetry, and 3-month trend analysis",
};

async function AuthenticatedGroceries() {
  const user = await getServerSession();
  if (!user) {
    redirect("/login?next=/groceries");
  }
  const overview = buildGroceryAnalyticsOverview();
  return <GroceryWorkspace user={user} initialOverview={overview} />;
}

export default function GroceriesPage() {
  return (
    <Suspense fallback={<AuthLoadingScreen />}>
      <AuthenticatedGroceries />
    </Suspense>
  );
}
