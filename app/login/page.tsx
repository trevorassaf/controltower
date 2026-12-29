import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthLoadingScreen } from "@/components/auth/AuthLoadingScreen";
import { LoginGate } from "@/components/auth/LoginGate";
import {
  getAuthConfigStatus,
  resolveRequestOrigin,
  sanitizeNextPath,
} from "@/lib/auth";
import { getServerSession } from "@/lib/session";

interface LoginPageProps {
  searchParams: Promise<{
    error?: string | string[];
    next?: string | string[];
  }>;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return value;
}

async function LoginGateContainer({ searchParams }: LoginPageProps) {
  const [user, params, reqHeaders] = await Promise.all([
    getServerSession(),
    searchParams,
    headers(),
  ]);

  const nextPath = sanitizeNextPath(firstParam(params.next));
  if (user) {
    redirect(nextPath);
  }

  const origin = resolveRequestOrigin(reqHeaders);
  const config = getAuthConfigStatus();
  const errorCode = firstParam(params.error);

  return (
    <LoginGate
      errorCode={errorCode}
      nextPath={nextPath}
      configured={config.configured}
      missingEnvVars={config.missing}
      callbackUrl={`${origin}/api/auth/google/callback`}
    />
  );
}

export default function LoginPage({ searchParams }: LoginPageProps) {
  return (
    <Suspense fallback={<AuthLoadingScreen />}>
      <LoginGateContainer searchParams={searchParams} />
    </Suspense>
  );
}
