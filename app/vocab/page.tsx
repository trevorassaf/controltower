import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AuthLoadingScreen } from "@/components/auth/AuthLoadingScreen";
import { VocabWorkspace } from "@/components/vocab/VocabWorkspace";
import { getServerSession } from "@/lib/session";
import { buildVocabOverview } from "@/lib/vocab/selector";

export const metadata: Metadata = {
  title: "MIND // VOCAB — CONTROL TOWER",
  description:
    "Daily adaptive vocabulary & idiom sparring drills with mastery telemetry and Google Drive sync",
};

async function AuthenticatedVocab({
  searchParams,
}: {
  searchParams: Promise<{ drive_connected?: string; launch?: string }>;
}) {
  const user = await getServerSession();
  if (!user) {
    redirect("/login?next=/vocab");
  }
  const params = await searchParams;
  const overview = buildVocabOverview();
  const autoLaunchSlot =
    params.launch === "morning" || params.launch === "evening"
      ? params.launch
      : undefined;
  return (
    <VocabWorkspace
      user={user}
      initialOverview={overview}
      driveConnectedJustNow={params.drive_connected === "1"}
      autoLaunchSlot={autoLaunchSlot}
    />
  );
}

export default function VocabPage(props: {
  searchParams: Promise<{ drive_connected?: string; launch?: string }>;
}) {
  return (
    <Suspense fallback={<AuthLoadingScreen />}>
      <AuthenticatedVocab searchParams={props.searchParams} />
    </Suspense>
  );
}
