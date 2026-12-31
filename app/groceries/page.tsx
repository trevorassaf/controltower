import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthLoadingScreen } from "@/components/auth/AuthLoadingScreen";
import { GroceryWorkspace } from "@/components/groceries/GroceryWorkspace";
import { buildGroceryAnalyticsOverview } from "@/lib/groceries/analytics";
import { getServerSession } from "@/lib/session";

export const metadata: Metadata = {
  title: "PROVISIONS // GROCERY & DOORDASH OPS — CONTROL TOWER",
  description:
    "Receipt OCR ingestion, DoorDash Gmail sync, SQLite ledger, $2,100 grocery & $500 DoorDash monthly budget telemetry",
};

async function AuthenticatedGroceries({
  searchParams,
}: {
  searchParams: Promise<{ gmail_connected?: string }>;
}) {
  const user = await getServerSession();
  if (!user) {
    redirect("/login?next=/groceries");
  }
  const params = await searchParams;
  const overview = buildGroceryAnalyticsOverview();
  return (
    <GroceryWorkspace
      user={user}
      initialOverview={overview}
      gmailConnectedJustNow={params.gmail_connected === "1"}
    />
  );
}

export default function GroceriesPage(props: {
  searchParams: Promise<{ gmail_connected?: string }>;
}) {
  return (
    <Suspense fallback={<AuthLoadingScreen />}>
      <AuthenticatedGroceries searchParams={props.searchParams} />
    </Suspense>
  );
}
