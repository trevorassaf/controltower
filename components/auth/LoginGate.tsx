"use client";

import { useEffect, useState } from "react";

interface LoginGateProps {
  errorCode?: string;
  nextPath: string;
  configured: boolean;
  missingEnvVars: string[];
  callbackUrl: string;
}

const ERROR_MESSAGES: Record<
  string,
  { code: string; title: string; detail: string }
> = {
  access_denied: {
    code: "ERR-403 // CONSENT REVOKED",
    title: "GOOGLE AUTHORIZATION CANCELLED",
    detail:
      "Sign-in was cancelled before Google granted authorization. Initiate a new handshake to continue.",
  },
  invalid_state: {
    code: "ERR-400 // STATE MISMATCH",
    title: "HANDSHAKE SESSION EXPIRED",
    detail:
      "The OAuth state token was missing or expired. Retry Google sign-in to start a fresh PKCE exchange.",
  },
  token_exchange_failed: {
    code: "ERR-502 // TOKEN EXCHANGE",
    title: "GOOGLE TOKEN EXCHANGE FAILED",
    detail:
      "Google rejected the authorization code exchange. Verify GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and the authorized redirect URI.",
  },
  invalid_token: {
    code: "ERR-401 // OIDC INTEGRITY",
    title: "IDENTITY TOKEN VERIFICATION FAILED",
    detail:
      "The returned OpenID Connect identity token failed audience, issuer, or nonce validation.",
  },
  unverified_email: {
    code: "ERR-403 // EMAIL UNVERIFIED",
    title: "VERIFIED GOOGLE EMAIL REQUIRED",
    detail:
      "Control Tower requires a Google account with a verified primary email address.",
  },
  unauthorized_account: {
    code: "ERR-403 // CLEARANCE DENIED",
    title: "ACCOUNT NOT ON OPERATOR ALLOWLIST",
    detail:
      "Your Google account is not authorized by ALLOWED_EMAILS / ALLOWED_DOMAINS for this node.",
  },
  config_missing: {
    code: "SYS-503 // AUTH NOT CONFIGURED",
    title: "GOOGLE OAUTH CREDENTIALS REQUIRED",
    detail:
      "Configure the required OAuth environment variables on this host before operators can sign in.",
  },
  oauth_error: {
    code: "ERR-500 // PROVIDER FAULT",
    title: "GOOGLE OAUTH HANDSHAKE ERROR",
    detail: "Google returned an unexpected OAuth error. Retry authentication.",
  },
};

const SECURITY_NODES = [
  { id: "n1", code: "OIDC-V2", label: "GOOGLE ID", active: true },
  { id: "n2", code: "PKCE-256", label: "S256 PROOF", active: true },
  { id: "n3", code: "HMAC-SHA", label: "SIGNED COOKIE", active: true },
  { id: "n4", code: "HTTPONLY", label: "ZERO-JS TOKEN", active: true },
];

function GoogleGlyph() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#4bd0ec"
        d="M21.8 12.23c0-.72-.06-1.41-.18-2.08H12v3.94h5.49a4.7 4.7 0 0 1-2.04 3.08v2.56h3.3c1.93-1.78 3.05-4.4 3.05-7.5Z"
      />
      <path
        fill="#ddf4f9"
        d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.98-3.46.98-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10.2 10.2 0 0 0 12 22Z"
      />
      <path
        fill="#ed6748"
        d="M6.28 13.74A6.14 6.14 0 0 1 5.96 12c0-.6.11-1.19.32-1.74V7.62H2.87A10.2 10.2 0 0 0 1.8 12c0 1.65.4 3.21 1.07 4.38l3.41-2.64Z"
      />
      <path
        fill="#3cc9e8"
        d="M12 6.05c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.75 2 12 2a10.2 10.2 0 0 0-9.13 5.62l3.41 2.64c.81-2.41 3.06-4.21 5.72-4.21Z"
      />
    </svg>
  );
}

function SecurityRing() {
  const outerCirc = 2 * Math.PI * 52;
  const midCirc = 2 * Math.PI * 39;

  return (
    <div className="relative flex items-center justify-center">
      <svg viewBox="0 0 140 140" className="h-[138px] w-[138px] select-none">
        <circle
          cx="70"
          cy="70"
          r="52"
          fill="none"
          stroke="rgba(60,201,232,0.12)"
          strokeWidth="4"
        />
        <circle
          cx="70"
          cy="70"
          r="39"
          fill="none"
          stroke="rgba(237,103,72,0.12)"
          strokeWidth="2.5"
        />
        <circle
          cx="70"
          cy="70"
          r="25"
          fill="rgba(4,7,9,0.92)"
          stroke="rgba(60,201,232,0.28)"
          strokeWidth="1"
        />

        {/* Primary cyan arc */}
        <circle
          cx="70"
          cy="70"
          r="52"
          fill="none"
          stroke="#3cc9e8"
          strokeWidth="4"
          strokeDasharray={`${(outerCirc * 0.44).toFixed(1)} ${outerCirc.toFixed(1)}`}
          transform="rotate(-115 70 70)"
        />
        {/* Coral-salmon alert arc */}
        <circle
          cx="70"
          cy="70"
          r="52"
          fill="none"
          stroke="#ed6748"
          strokeWidth="4"
          strokeDasharray={`34 ${outerCirc.toFixed(1)}`}
          transform="rotate(135 70 70)"
        />
        {/* Inner coral arc */}
        <circle
          cx="70"
          cy="70"
          r="39"
          fill="none"
          stroke="#ed6748"
          strokeWidth="2.4"
          strokeDasharray={`${(midCirc * 0.32).toFixed(1)} ${midCirc.toFixed(1)}`}
          transform="rotate(-30 70 70)"
        />
        {/* Inner frost-white accent */}
        <circle
          cx="70"
          cy="70"
          r="39"
          fill="none"
          stroke="#ddf4f9"
          strokeWidth="2"
          strokeDasharray={`24 ${midCirc.toFixed(1)}`}
          transform="rotate(120 70 70)"
        />

        {/* Crosshair ticks */}
        <line x1="70" y1="8" x2="70" y2="15" stroke="#3cc9e8" strokeWidth="1" opacity="0.7" />
        <line x1="70" y1="125" x2="70" y2="132" stroke="#3cc9e8" strokeWidth="1" opacity="0.7" />
        <line x1="8" y1="70" x2="15" y2="70" stroke="#ed6748" strokeWidth="1" opacity="0.7" />
        <line x1="125" y1="70" x2="132" y2="70" stroke="#ed6748" strokeWidth="1" opacity="0.7" />

        {/* Center lock indicator */}
        <text
          x="70"
          y="67"
          textAnchor="middle"
          fill="#ddf4f9"
          fontSize="11"
          fontFamily="var(--font-jetbrains-mono), monospace"
          fontWeight="600"
          letterSpacing="1.6"
        >
          AUTH
        </text>
        <text
          x="70"
          y="80"
          textAnchor="middle"
          fill="#ed6748"
          fontSize="7.5"
          fontFamily="var(--font-jetbrains-mono), monospace"
          letterSpacing="1.2"
        >
          LOCKED
        </text>
      </svg>
    </div>
  );
}

export function LoginGate({
  errorCode,
  nextPath,
  configured,
  missingEnvVars,
  callbackUrl,
}: LoginGateProps) {
  const [utcTime, setUtcTime] = useState<string>("--:--:-- UTC");
  const [isRedirecting, setIsRedirecting] = useState<boolean>(false);

  useEffect(() => {
    const updateClock = () => {
      setUtcTime(`${new Date().toISOString().slice(11, 19)} UTC`);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const activeError = errorCode
    ? ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.oauth_error
    : !configured
      ? ERROR_MESSAGES.config_missing
      : null;

  const googleStartHref =
    nextPath && nextPath !== "/"
      ? `/api/auth/google?next=${encodeURIComponent(nextPath)}`
      : "/api/auth/google";

  const handleGoogleSignIn = () => {
    if (!configured || isRedirecting) return;
    setIsRedirecting(true);
    window.location.assign(googleStartHref);
  };

  return (
    <div className="fui-chroma-grid relative flex min-h-screen w-full flex-col p-3 sm:p-4 lg:p-5">
      {/* Atmospheric vignette, micro-scanlines, and subtle optical film grain */}
      <div className="fui-grunge-overlay" aria-hidden="true" />
      <div className="fui-grain-layer" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1620px] flex-1 flex-col">
        {/* Top Minimalist Command Bar matching dashboard chrome */}
        <header className="mb-6 pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <div className="fui-white-pill rounded-[2px] px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.2em]">
                CT / 0.873.2 // PL.98
              </div>

              <div className="hidden items-center gap-2 sm:flex" aria-hidden="true">
                <span className="h-4 w-4 border-2 border-[#3cc9e8]/75" />
                <span className="h-4 w-4 border-2 border-[#b7c9cd]/65" />
                <span className="h-4 w-1.5 bg-[#3cc9e8]" />
                <span className="h-4 w-1 bg-[#ed6748]/70" />
              </div>

              <div className="flex items-center gap-2 border-l border-[#3cc9e8]/20 pl-3 font-mono text-[10px] tracking-[0.18em] text-[#8ba2a8]">
                <span className="h-1.5 w-1.5 bg-[#ed6748] animate-fui-pulse" />
                <span className="text-[#ed6748]">ACCESS GATE</span>
                <span className="text-[#2b3c42]">{"//"}</span>
                <span>CLEARANCE REQUIRED</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 sm:justify-end">
              <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.16em]">
                <span className="text-[#566b72]">TERMINAL PORT</span>
                <span className="chroma-teal">AUTH-V1.0</span>
                <span className="text-[#4a5c63]">|</span>
                <span className="text-[#789198]">{utcTime}</span>
              </div>

              <div className="flex items-center gap-2 border border-[#ed6748]/55 bg-[#1c100e] px-2.5 py-1 font-mono text-[10px] tracking-[0.18em] text-[#ed6748]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#ed6748] animate-fui-pulse" />
                LOCKED
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full border border-[#3cc9e8]/70" />
            <div className="fui-hairline flex-1" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9]/80" />
          </div>
        </header>

        {/* Centered FUI Authentication Console */}
        <main className="mx-auto my-auto grid w-full max-w-[920px] grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_310px]">
          {/* Primary Access Clearance Panel */}
          <section className="fui-zone flex flex-col justify-between p-5 sm:p-7">
            <div>
              {/* Top pill & protocol tag */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.22em] text-[#556b72]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#3cc9e8]" />
                  <span>IDENTITY HANDSHAKE</span>
                  <span className="text-[#2b3c42]">{"//"}</span>
                  <span className="text-[#9cb4b9]">GOOGLE OIDC</span>
                </div>
                <div className="fui-white-pill rounded-[2px] px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-[0.18em]">
                  13 / 3.65.2 // GATE
                </div>
              </div>

              {/* Hero Display */}
              <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div className="flex items-baseline gap-3">
                    <h1 className="chroma-red font-sans text-5xl font-light leading-none tracking-[0.1em] sm:text-[56px]">
                      A25X
                    </h1>
                    <span className="chroma-teal font-sans text-xl font-light tracking-[0.2em] sm:text-2xl">
                      CONTROL TOWER
                    </span>
                  </div>
                  <p className="chroma-white mt-2 font-mono text-[10px] tracking-[0.2em] opacity-85">
                    SYNTHESIS PORT B3 // OPERATOR VERIFICATION
                  </p>
                </div>

                {/* Vertical 4-dot telemetry stack */}
                <div className="hidden items-center gap-2.5 sm:flex">
                  <div className="flex flex-col gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3cc9e8]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#ed6748]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[#3cc9e8]" />
                  </div>
                  <div className="space-y-1 font-mono text-[8px] leading-none tracking-[0.14em]">
                    <div className="text-[#8ba2a8]">OAUTH-2.0</div>
                    <div className="text-[#697e85]">PKCE-S256</div>
                    <div className="text-[#ed6748]">GATE LOCKED</div>
                    <div className="text-[#3cc9e8]">TLS READY</div>
                  </div>
                </div>
              </div>

              <div className="fui-hairline my-5" />

              {/* Operator Brief */}
              <p className="max-w-xl font-sans text-sm leading-relaxed tracking-[0.04em] text-[#9cb4b9]">
                Operator clearance is required to access live Control Tower telemetry,
                node matrix diagnostics, and synthesis port controls. Authenticate with
                your Google account to establish an encrypted session.
              </p>

              {/* Error or Configuration Alert */}
              {activeError && (
                <div
                  role="alert"
                  className="mt-5 border border-[#ed6748]/55 bg-[#1b0f0d]/90 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[9px] tracking-[0.18em] text-[#ed6748]">
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 w-1.5 bg-[#ed6748]" />
                      {activeError.code}
                    </span>
                    <span>ALERT</span>
                  </div>
                  <div className="mt-1.5 font-sans text-xs font-medium tracking-[0.12em] text-[#f3d4cd]">
                    {activeError.title}
                  </div>
                  <p className="mt-1 font-mono text-[10px] leading-relaxed text-[#b79088]">
                    {activeError.detail}
                  </p>

                  {!configured && missingEnvVars.length > 0 && (
                    <div className="mt-3 border-t border-[#ed6748]/25 pt-2.5 font-mono text-[10px] text-[#c8dce2]">
                      <div className="text-[9px] tracking-[0.16em] text-[#ed6748]">
                        MISSING ENV VARS:
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {missingEnvVars.map((envVar) => (
                          <code
                            key={envVar}
                            className="border border-[#ed6748]/35 bg-[#080b0e] px-2 py-0.5 text-[10px] text-[#ddf4f9]"
                          >
                            {envVar}
                          </code>
                        ))}
                      </div>
                      <div className="mt-2.5 text-[9px] tracking-[0.14em] text-[#789198]">
                        AUTHORIZED REDIRECT URI:
                      </div>
                      <code className="mt-1 block break-all border border-[#3cc9e8]/25 bg-[#080b0e] px-2 py-1 text-[10px] text-[#3cc9e8]">
                        {callbackUrl}
                      </code>
                    </div>
                  )}
                </div>
              )}

              {/* Primary Google OAuth Trigger */}
              <div className="mt-6">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={!configured || isRedirecting}
                  className={`fui-chamfer group relative flex w-full items-center justify-between border px-5 py-3.5 text-left transition-all ${
                    configured
                      ? "cursor-pointer border-[#3cc9e8]/75 bg-[#0b1820]/95 text-[#e4f6fa] shadow-[0_0_24px_rgba(60,201,232,0.14)] hover:border-[#4bd0ec] hover:bg-[#0f232e] hover:shadow-[0_0_30px_rgba(60,201,232,0.24)] active:translate-y-[1px]"
                      : "cursor-not-allowed border-[#3cc9e8]/20 bg-[#0a1015]/70 text-[#556a75]"
                  }`}
                >
                  <span className="flex items-center gap-3.5">
                    <span className="flex h-8 w-8 items-center justify-center border border-[#3cc9e8]/40 bg-[#070d12]">
                      <GoogleGlyph />
                    </span>
                    <span className="flex flex-col">
                      <span className="font-sans text-sm font-semibold tracking-[0.16em] text-[#e4f6fa]">
                        {isRedirecting
                          ? "INITIATING GOOGLE HANDSHAKE..."
                          : "SIGN IN WITH GOOGLE"}
                      </span>
                      <span className="font-mono text-[9px] tracking-[0.16em] text-[#6d8790] group-hover:text-[#3cc9e8]">
                        {configured
                          ? "OAUTH 2.0 + OPENID CONNECT // ENCRYPTED SESSION"
                          : "CONFIGURE GOOGLE OAUTH ENV VARS TO ENABLE"}
                      </span>
                    </span>
                  </span>

                  <span className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[#3cc9e8]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        configured ? "bg-[#3cc9e8] animate-fui-pulse" : "bg-[#ed6748]"
                      }`}
                    />
                    <span className="hidden sm:inline">
                      {isRedirecting ? "SYNC" : "PROCEED →"}
                    </span>
                  </span>
                </button>
              </div>
            </div>

            {/* Bottom Micro Telemetry Footer */}
            <div className="mt-7 border-t border-[#3cc9e8]/15 pt-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[9px] tracking-[0.16em] text-[#52646b]">
                <span>SESSION TTL // 7 DAYS</span>
                <span className="text-[#3cc9e8]/80">SCOPE // OPENID EMAIL PROFILE</span>
              </div>
            </div>
          </section>

          {/* Right Security Telemetry Side Panel */}
          <aside className="fui-zone flex flex-col justify-between gap-5 p-5">
            <div>
              <div className="flex items-center justify-between font-mono text-[8px] tracking-[0.2em] text-[#52646b]">
                <span>SECURITY TELEMETRY</span>
                <span className="text-[#3cc9e8]">CLEARANCE L2</span>
              </div>

              <div className="mt-3 flex justify-center">
                <SecurityRing />
              </div>

              <div className="fui-hairline my-4" />

              {/* 2x2 Diagonal-Wedge Port Tiles */}
              <div className="grid grid-cols-2 gap-2.5">
                {SECURITY_NODES.map((node) => (
                  <div key={node.id} className="flex items-center gap-2">
                    <span className="fui-port-tile-active flex h-8 w-8 shrink-0 items-center justify-center">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9] shadow-[0_0_6px_#ddf4f9]" />
                    </span>
                    <div className="min-w-0 font-mono leading-tight">
                      <div className="truncate text-[8px] tracking-[0.12em] text-[#3cc9e8]">
                        {node.code}
                      </div>
                      <div className="truncate text-[9px] tracking-[0.1em] text-[#b4cad0]">
                        {node.label}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Oscilloscope status readout */}
            <div className="fui-osc-grid border border-[#3cc9e8]/20 p-3">
              <div className="flex items-center justify-between font-mono text-[8px] tracking-[0.18em] text-[#556a75]">
                <span>NODE STATUS</span>
                <span className={configured ? "text-[#3cc9e8]" : "text-[#ed6748]"}>
                  {configured ? "READY" : "SETUP REQ"}
                </span>
              </div>
              <div className="mt-2 space-y-1.5 font-mono text-[9px] tracking-[0.14em]">
                <div className="flex justify-between">
                  <span className="text-[#556a75]">HOST</span>
                  <span className="text-[#9cb4b9]">CONTROLTOWER-VM</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#556a75]">ZONE</span>
                  <span className="text-[#9cb4b9]">US-WEST1-B</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#556a75]">COOKIE</span>
                  <span className="text-[#3cc9e8]">HTTPONLY / LAX</span>
                </div>
              </div>
            </div>
          </aside>
        </main>
      </div>
    </div>
  );
}
