import { NextRequest, NextResponse } from "next/server";
import {
  resolveRequestOrigin,
  SESSION_COOKIE_NAME,
  shouldUseSecureCookies,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  const origin = resolveRequestOrigin(request.headers, request.nextUrl.origin);
  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: shouldUseSecureCookies(origin),
    path: "/",
    maxAge: 0,
  });
  return response;
}
