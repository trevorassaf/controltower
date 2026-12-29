import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthLoadingScreen } from "@/components/auth/AuthLoadingScreen";
import { ControlTowerDashboard } from "@/components/dashboard/ControlTowerDashboard";
import { getServerSession } from "@/lib/session";

async function AuthenticatedDashboard() {
  const user = await getServerSession();
  if (!user) {
    redirect("/login");
  }
  return <ControlTowerDashboard user={user} />;
}

export default function Home() {
  return (
    <Suspense fallback={<AuthLoadingScreen />}>
      <AuthenticatedDashboard />
    </Suspense>
  );
}
