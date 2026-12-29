"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type GlitchVariant = "chroma" | "tear" | "vhold" | "surge" | "stutter";

const GLITCH_VARIANTS: {
  id: GlitchVariant;
  label: string;
  durationMs: number;
}[] = [
  { id: "chroma", label: "BURST // CHROMA-SNAP", durationMs: 460 },
  { id: "tear", label: "BURST // TEAR-SWEEP", durationMs: 500 },
  { id: "vhold", label: "BURST // V-HOLD JOLT", durationMs: 480 },
  { id: "surge", label: "BURST // PHASE SURGE", durationMs: 520 },
  { id: "stutter", label: "BURST // SIGNAL STUTTER", durationMs: 500 },
];

interface LoginGateProps {
  errorCode?: string;
  nextPath: string;
  configured: boolean;
  missingEnvVars: string[];
  callbackUrl: string;
}

const ERROR_MESSAGES: Record<string, { title: string; detail: string }> = {
  access_denied: {
    title: "SIGN-IN CANCELLED",
    detail: "Google authorization was cancelled. Try again to continue.",
  },
  invalid_state: {
    title: "SESSION EXPIRED",
    detail: "Your sign-in session expired. Please try again.",
  },
  token_exchange_failed: {
    title: "AUTHENTICATION FAILED",
    detail: "Could not complete Google sign-in. Please try again.",
  },
  invalid_token: {
    title: "VERIFICATION FAILED",
    detail: "Could not verify your Google identity token.",
  },
  unverified_email: {
    title: "UNVERIFIED EMAIL",
    detail: "A verified Google email address is required.",
  },
  unauthorized_account: {
    title: "ACCESS DENIED",
    detail: "This Google account is not authorized to access Control Tower.",
  },
  config_missing: {
    title: "AUTH NOT CONFIGURED",
    detail: "Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and AUTH_SECRET to enable sign-in.",
  },
  oauth_error: {
    title: "SIGN-IN ERROR",
    detail: "An unexpected error occurred during Google sign-in.",
  },
};

function GoogleGlyph({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`${className} shrink-0`} aria-hidden="true">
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

/* Geometric tactical X emblem inspired by red-blue-dashboard-5.jpg */
function TacticalGlyph() {
  return (
    <svg viewBox="0 0 36 36" className="h-8 w-8" aria-hidden="true">
      <path
        d="M5 7 L15 7 L20 13 L25 7 L31 7 L23 17 L31 29 L24 29 L18 21 L12 29 L5 29 L14 18 Z"
        fill="#080b0e"
      />
      <rect x="6" y="16" width="5" height="4" fill="#080b0e" />
    </svg>
  );
}

const DIAL_TICKS = Array.from({ length: 72 }, (_, idx) => {
  const angleDeg = idx * 5;
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const isMajor = idx % 6 === 0;
  const isMid = idx % 3 === 0 && !isMajor;
  const rOuter = 122;
  const rInner = isMajor ? 111 : isMid ? 115 : 118;
  return {
    angleDeg,
    isMajor,
    x1: (230 + Math.cos(rad) * rInner).toFixed(2),
    y1: (300 + Math.sin(rad) * rInner).toFixed(2),
    x2: (230 + Math.cos(rad) * rOuter).toFixed(2),
    y2: (300 + Math.sin(rad) * rOuter).toFixed(2),
    lx: (230 + Math.cos(rad) * 100).toFixed(2),
    ly: (300 + Math.sin(rad) * 100).toFixed(2),
  };
});

const CORE_STARS = [
  { x: 212, y: 274, r: 0.9, o: 0.75 },
  { x: 244, y: 269, r: 1.1, o: 0.85 },
  { x: 256, y: 294, r: 0.8, o: 0.6 },
  { x: 204, y: 312, r: 1.0, o: 0.7 },
  { x: 238, y: 326, r: 1.2, o: 0.8 },
  { x: 221, y: 334, r: 0.8, o: 0.55 },
  { x: 196, y: 292, r: 0.9, o: 0.65 },
  { x: 263, y: 314, r: 0.9, o: 0.7 },
  { x: 231, y: 286, r: 1.1, o: 0.65 },
  { x: 217, y: 306, r: 0.8, o: 0.5 },
  { x: 249, y: 307, r: 0.9, o: 0.65 },
  { x: 226, y: 262, r: 0.7, o: 0.6 },
];

interface OrbitingSatellite {
  orbitRadius: number;
  nodeRadius: number;
  color: string;
  durationSec: number;
  delaySec: number;
  reverse?: boolean;
}

const SATELLITE_NODES: OrbitingSatellite[] = [
  { orbitRadius: 142, nodeRadius: 10.5, color: "#ed6748", durationSec: 46, delaySec: -8 },
  { orbitRadius: 142, nodeRadius: 8, color: "#4bd0ec", durationSec: 72, delaySec: -34, reverse: true },
  { orbitRadius: 128, nodeRadius: 7, color: "#4bd0ec", durationSec: 58, delaySec: -20 },
  { orbitRadius: 90, nodeRadius: 7.5, color: "#ed6748", durationSec: 34, delaySec: -10, reverse: true },
  { orbitRadius: 154, nodeRadius: 6.5, color: "#3cc9e8", durationSec: 88, delaySec: -48 },
  { orbitRadius: 84, nodeRadius: 6.5, color: "#4bd0ec", durationSec: 24, delaySec: -5 },
  { orbitRadius: 46, nodeRadius: 4.5, color: "#ed6748", durationSec: 18, delaySec: -9, reverse: true },
];

function buildEllipseOrbitPath(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  reverse = false
): string {
  const sweep = reverse ? 0 : 1;
  return `M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 ${sweep} ${cx + rx} ${cy} A ${rx} ${ry} 0 1 ${sweep} ${cx - rx} ${cy}`;
}

const ELLIPSE_ORBIT_OUTER = buildEllipseOrbitPath(230, 300, 86, 262, false);
const ELLIPSE_ORBIT_INNER = buildEllipseOrbitPath(234, 302, 58, 196, true);
const ELLIPSE_ORBIT_CORAL = buildEllipseOrbitPath(224, 296, 102, 236, false);

/* Cyberpunk red-blue chromatic shift silhouette of the core astrolabe */
function AstrolabeChromaGhost({
  color,
  className,
}: {
  color: string;
  className: string;
}) {
  return (
    <g
      className={className}
      fill="none"
      stroke={color}
      style={{ mixBlendMode: "screen" }}
    >
      <g transform="rotate(-24 230 300)">
        <ellipse cx="230" cy="300" rx="86" ry="262" strokeWidth="2.4" />
        <ellipse cx="234" cy="302" rx="58" ry="196" strokeWidth="1.4" />
      </g>
      <circle cx="230" cy="300" r="128" strokeWidth="1.6" strokeDasharray="68 22 18 22" />
      <circle cx="230" cy="300" r="90" strokeWidth="2.4" strokeDasharray="54 24 14 26" />
      <circle cx="230" cy="300" r="60" strokeWidth="3.5" />
      <path d="M 164 384 L 200 352 L 260 352 L 296 384" strokeWidth="2" />
      <line x1="230" y1="300" x2="210" y2="246" strokeWidth="2.6" />
    </g>
  );
}

/* Cyberpunk Solar-Eclipse Astrolabe Reticle + Interactive Orange/Cyan Glitch */
function OrbitalAstrolabePanel({
  activeGlitch,
  glitchKey,
  onEnterGlitch,
  onMoveGlitch,
}: {
  activeGlitch: GlitchVariant | null;
  glitchKey: number;
  onEnterGlitch: () => void;
  onMoveGlitch: () => void;
}) {
  const activeMeta = activeGlitch
    ? GLITCH_VARIANTS.find((v) => v.id === activeGlitch)
    : null;

  const redClass = activeGlitch
    ? `glitch-${activeGlitch}-red`
    : "cyber-ghost-red-idle";
  const blueClass = activeGlitch
    ? `glitch-${activeGlitch}-blue`
    : "cyber-ghost-blue-idle";
  const mainClass = activeGlitch ? `glitch-${activeGlitch}-main` : "";
  const orbGlitchClass = activeGlitch ? `orb-glitch-${activeGlitch}` : "";
  const sliceClass = activeGlitch
    ? "glitch-slices-active"
    : "cyber-slices-idle";

  return (
    <div
      onMouseEnter={onEnterGlitch}
      onMouseMove={onMoveGlitch}
      className="relative flex h-full min-h-[540px] flex-col justify-between overflow-hidden border-b border-[#3cc9e8]/18 bg-[#04070b] md:border-r md:border-b-0"
    >
      {/* Electric cyan + signature coral-orange cyberpunk radial blooms */}
      <div
        className="pointer-events-none absolute -top-20 -left-16 h-80 w-80 rounded-full bg-[#3cc9e8]/16 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 h-72 w-72 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#ed6748]/20 blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-14 -bottom-16 h-72 w-72 rounded-full bg-[#1e7bff]/16 blur-3xl"
        aria-hidden="true"
      />

      {/* Fine CRT horizontal scanline texture inside astrolabe bay */}
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, rgba(60,201,232,0.05) 0px, rgba(60,201,232,0.05) 1px, transparent 1px, transparent 4px)",
        }}
        aria-hidden="true"
      />

      {/* Sweeping vertical holographic scan beam */}
      <div
        className="cyber-scan-beam pointer-events-none absolute inset-x-0 top-0 z-20 h-20"
        style={{
          background:
            "linear-gradient(180deg, transparent 0%, rgba(60,201,232,0.09) 45%, rgba(237,103,72,0.18) 52%, transparent 100%)",
        }}
        aria-hidden="true"
      />

      {/* Subtle diagonal glass reflection sheen across panel */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "linear-gradient(126deg, transparent 44%, rgba(212,243,249,0.04) 44.5%, rgba(60,201,232,0.045) 56%, transparent 56.5%)",
        }}
        aria-hidden="true"
      />

      {/* Top cyberpunk HUD corner overlay */}
      <div
        className="pointer-events-none relative z-20 flex items-center justify-between px-5 pt-4 font-mono text-[9px] tracking-[0.2em]"
        aria-hidden="true"
      >
        <div className="flex items-center gap-2 text-[#4bd0ec]">
          <span className="h-2 w-2 border border-[#ed6748] bg-[#ed6748]/40" />
          <span className="cyber-flicker">OPTIC // 0x4F</span>
        </div>
        <div className="text-[#ed6748]/90">
          {activeMeta ? activeMeta.label : "CHROMA Δ±1.5PX"}
        </div>
      </div>

      {/* Centerpiece Cyberpunk Astrolabe / Orbital Core SVG */}
      <div className="relative z-10 flex flex-1 items-center justify-center px-2 py-1">
        <svg
          viewBox="0 0 460 600"
          className="h-full max-h-[590px] w-full select-none"
          aria-hidden="true"
        >
          <defs>
            {/* Coral-orange solar-eclipse corona */}
            <radialGradient id="eclipseCorona" cx="50%" cy="32%" r="54%">
              <stop offset="0%" stopColor="#fff4d6" stopOpacity="0.96" />
              <stop offset="28%" stopColor="#ff9b54" stopOpacity="0.82" />
              <stop offset="56%" stopColor="#ed6748" stopOpacity="0.52" />
              <stop offset="82%" stopColor="#ed6748" stopOpacity="0.14" />
              <stop offset="100%" stopColor="#04070b" stopOpacity="0" />
            </radialGradient>

            {/* Inner dark planetary core */}
            <radialGradient id="eclipseCore" cx="50%" cy="54%" r="55%">
              <stop offset="0%" stopColor="#160c09" stopOpacity="0.96" />
              <stop offset="72%" stopColor="#07090e" stopOpacity="0.98" />
              <stop offset="100%" stopColor="#2a130c" stopOpacity="0.95" />
            </radialGradient>

            {/* Signature coral-orange solar rim stroke */}
            <linearGradient id="solarRim" x1="50%" y1="0%" x2="50%" y2="100%">
              <stop offset="0%" stopColor="#fff6de" />
              <stop offset="30%" stopColor="#ff9e52" />
              <stop offset="65%" stopColor="#ed6748" />
              <stop offset="100%" stopColor="#993b25" />
            </linearGradient>

            {/* Electric cyan-to-blue orbital stroke */}
            <linearGradient id="cyberBlueArc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#4bd0ec" />
              <stop offset="55%" stopColor="#2b95ff" />
              <stop offset="100%" stopColor="#3cc9e8" />
            </linearGradient>

            {/* Luminous orbital flares */}
            <radialGradient id="amberNodeFlare" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#fff8e1" stopOpacity="1" />
              <stop offset="30%" stopColor="#ff9b54" stopOpacity="0.88" />
              <stop offset="65%" stopColor="#ed6748" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#ed6748" stopOpacity="0" />
            </radialGradient>

            <radialGradient id="cyanNodeFlare" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#eefcff" stopOpacity="1" />
              <stop offset="30%" stopColor="#4bd0ec" stopOpacity="0.86" />
              <stop offset="68%" stopColor="#2b95ff" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#2b95ff" stopOpacity="0" />
            </radialGradient>

            <filter id="glowStrong" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4.8" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            <filter id="glowSoft" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="2.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Coral-Orange & Electric-Cyan Chromatic Shift Ghost Layers */}
          <AstrolabeChromaGhost color="#ed6748" className={redClass} />
          <AstrolabeChromaGhost color="#3cc9e8" className={blueClass} />

          {/* Main Sharp Astrolabe Group with On-Hover Glitch Jitter */}
          <g className={mainClass}>
            {/* Corner cyberpunk targeting brackets */}
            <g stroke="#3cc9e8" strokeWidth="1.2" opacity="0.55" fill="none">
              <polyline points="20,42 20,20 42,20" />
              <polyline points="418,20 440,20 440,42" stroke="#ed6748" />
              <polyline points="20,558 20,580 42,580" stroke="#ed6748" />
              <polyline points="418,580 440,580 440,558" />
            </g>

            {/* Top-right geometric hexagon cluster */}
            <g transform="translate(328, 30)" opacity="0.78">
              <polygon
                points="26,0 52,15 52,45 26,60 0,45 0,15"
                fill="rgba(60,201,232,0.08)"
                stroke="#ddf4f9"
                strokeWidth="1.2"
              />
              <polygon
                points="64,18 86,31 86,57 64,70 42,57 42,31"
                fill="rgba(237,103,72,0.1)"
                stroke="#ed6748"
                strokeWidth="1.1"
              />
              <polygon
                points="26,46 42,55 42,73 26,82 10,73 10,55"
                fill="rgba(60,201,232,0.1)"
                stroke="#4bd0ec"
                strokeWidth="1"
              />
            </g>

            {/* Background crosshair axes */}
            <line x1="230" y1="64" x2="230" y2="536" stroke="#3cc9e8" strokeWidth="0.7" opacity="0.2" />
            <line x1="34" y1="300" x2="426" y2="300" stroke="#ed6748" strokeWidth="0.7" opacity="0.2" />

            {/* Sweeping tilted elliptical cyberpunk orbits + orbiting flare orbs */}
            <g transform="rotate(-24 230 300)">
              <ellipse
                cx="230"
                cy="300"
                rx="86"
                ry="262"
                fill="none"
                stroke="url(#cyberBlueArc)"
                strokeWidth="2.3"
                opacity="0.86"
                filter="url(#glowSoft)"
              />
              <ellipse
                cx="230"
                cy="300"
                rx="79"
                ry="254"
                fill="none"
                stroke="#ddf4f9"
                strokeWidth="0.8"
                strokeDasharray="16 8 4 8"
                opacity="0.52"
              />
              <ellipse
                cx="234"
                cy="302"
                rx="58"
                ry="196"
                fill="none"
                stroke="#4bd0ec"
                strokeWidth="1.3"
                opacity="0.62"
              />
              {/* Counter-accent coral-orange glitch ellipse */}
              <ellipse
                cx="224"
                cy="296"
                rx="102"
                ry="236"
                fill="none"
                stroke="#ed6748"
                strokeWidth="0.95"
                strokeDasharray="10 12 3 12"
                opacity="0.48"
              />
            </g>

            {/* Outer slow-rotating precision calibration ring */}
            <g className="animate-orbit-slow">
              <circle
                cx="230"
                cy="300"
                r="142"
                fill="none"
                stroke="#3cc9e8"
                strokeWidth="0.9"
                strokeDasharray="2 7"
                opacity="0.45"
              />
              <circle
                cx="230"
                cy="300"
                r="128"
                fill="none"
                stroke="#ddf4f9"
                strokeWidth="1.2"
                strokeDasharray="68 22 18 22"
                opacity="0.8"
              />
              <circle
                cx="230"
                cy="300"
                r="122"
                fill="none"
                stroke="#2b95ff"
                strokeWidth="1.3"
                opacity="0.68"
              />

              {DIAL_TICKS.map((t) => (
                <line
                  key={t.angleDeg}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={t.isMajor ? "#ddf4f9" : t.angleDeg % 15 === 0 ? "#ed6748" : "#4bd0ec"}
                  strokeWidth={t.isMajor ? "1.4" : "0.8"}
                  opacity={t.isMajor ? 0.9 : 0.55}
                />
              ))}

              {DIAL_TICKS.filter((t) => t.angleDeg % 60 === 0).map((t) => (
                <text
                  key={`lbl-${t.angleDeg}`}
                  x={t.lx}
                  y={t.ly}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#9ed8e8"
                  fontSize="7.5"
                  fontFamily="var(--font-jetbrains-mono), monospace"
                  letterSpacing="0.8"
                >
                  {String(t.angleDeg).padStart(3, "0")}
                </text>
              ))}
            </g>

            {/* Counter-rotating sky-cyan + coral-orange tracking rings */}
            <g className="animate-orbit-reverse">
              <circle
                cx="230"
                cy="300"
                r="90"
                fill="none"
                stroke="#4bd0ec"
                strokeWidth="2.4"
                strokeDasharray="54 24 14 26"
                opacity="0.8"
              />
              <circle
                cx="230"
                cy="300"
                r="84"
                fill="none"
                stroke="#ed6748"
                strokeWidth="1.8"
                strokeDasharray="24 42"
                opacity="0.86"
              />
            </g>

            {/* Solar-Eclipse Radiant Coral-Orange Core */}
            <circle cx="230" cy="288" r="86" fill="url(#eclipseCorona)" opacity="0.95" />
            <circle
              cx="230"
              cy="300"
              r="60"
              fill="url(#eclipseCore)"
              stroke="url(#solarRim)"
              strokeWidth="3.4"
              filter="url(#glowStrong)"
            />
            <path
              d="M 184 261 A 60 60 0 0 1 276 261"
              fill="none"
              stroke="#fff7e2"
              strokeWidth="3.8"
              strokeLinecap="round"
              filter="url(#glowStrong)"
              opacity="0.96"
            />

            {/* Interior coordinate grid + star speckles */}
            <circle cx="230" cy="300" r="46" fill="none" stroke="#ed6748" strokeWidth="0.7" strokeDasharray="3 4" opacity="0.52" />
            <circle cx="230" cy="300" r="28" fill="none" stroke="#4bd0ec" strokeWidth="0.7" opacity="0.45" />
            <line x1="184" y1="300" x2="276" y2="300" stroke="#ed6748" strokeWidth="0.7" opacity="0.4" />
            <line x1="230" y1="254" x2="230" y2="346" stroke="#4bd0ec" strokeWidth="0.7" opacity="0.38" />

            {CORE_STARS.map((s, i) => (
              <circle
                key={i}
                cx={s.x}
                cy={s.y}
                r={s.r}
                fill={i % 3 === 0 ? "#ffaa70" : i % 2 === 0 ? "#4bd0ec" : "#ddf4f9"}
                opacity={s.o}
              />
            ))}

            {/* Glowing coral-orange radial pointer needles inside core */}
            <line
              x1="230"
              y1="300"
              x2="210"
              y2="246"
              stroke="#f47557"
              strokeWidth="2.6"
              strokeLinecap="round"
              filter="url(#glowSoft)"
            />
            <line
              x1="230"
              y1="300"
              x2="262"
              y2="242"
              stroke="#4bd0ec"
              strokeWidth="1.3"
              opacity="0.88"
            />

            {/* Lower optical bridge bracket beneath core */}
            <path
              d="M 164 384 L 200 352 L 260 352 L 296 384"
              fill="none"
              stroke="#ddf4f9"
              strokeWidth="1.8"
              opacity="0.78"
            />
            <circle
              cx="230"
              cy="352"
              r="12"
              fill="rgba(60,201,232,0.18)"
              stroke="#4bd0ec"
              strokeWidth="1.4"
            />

            {/* Orbiting satellite mini-reticles + elliptical flare orbs with live chromatic glitch */}
            <g className={orbGlitchClass}>
              {/* Satellite mini-reticles at slow independent speeds with depth fade */}
              {SATELLITE_NODES.map((n, idx) => (
                <g
                  key={idx}
                  className="animate-orb-ring"
                  style={{
                    animationDuration: `${n.durationSec}s`,
                    animationDelay: `${n.delaySec}s`,
                    animationDirection: n.reverse ? "reverse" : "normal",
                  }}
                >
                  <g transform={`translate(${230 + n.orbitRadius}, 300)`}>
                    <g
                      className="animate-orb-depth"
                      style={{
                        animationDuration: `${n.durationSec}s`,
                        animationDelay: `${n.delaySec}s`,
                      }}
                    >
                      <circle
                        cx="0"
                        cy="0"
                        r={n.nodeRadius}
                        fill="none"
                        stroke={n.color}
                        strokeWidth="1.2"
                        strokeDasharray="6 3"
                        opacity="0.88"
                      />
                      <circle
                        cx="0"
                        cy="0"
                        r={n.nodeRadius * 0.44}
                        fill="none"
                        stroke="#ddf4f9"
                        strokeWidth="0.8"
                        opacity="0.8"
                      />
                      <circle cx="0" cy="0" r="1.9" fill={n.color} />
                    </g>
                  </g>
                </g>
              ))}

              {/* Luminous planetary flare orbs gliding slowly along tilted ellipses with 3D depth fade */}
              <g transform="rotate(-24 230 300)">
                {/* Flare orb #1: cyan orb gliding along outer cyan ellipse (42s clockwise) */}
                <g>
                  <animateMotion
                    dur="42s"
                    repeatCount="indefinite"
                    begin="-8s"
                    path={ELLIPSE_ORBIT_OUTER}
                  />
                  <g>
                    <animate
                      attributeName="opacity"
                      values="1;0.62;0.24;0.62;1"
                      keyTimes="0;0.25;0.5;0.75;1"
                      dur="42s"
                      begin="-8s"
                      repeatCount="indefinite"
                    />
                    <animateTransform
                      attributeName="transform"
                      type="scale"
                      values="1.06;0.92;0.76;0.92;1.06"
                      keyTimes="0;0.25;0.5;0.75;1"
                      dur="42s"
                      begin="-8s"
                      repeatCount="indefinite"
                    />
                    <circle cx="0" cy="0" r="24" fill="url(#cyanNodeFlare)" />
                    <circle cx="0" cy="0" r="15" fill="none" stroke="#4bd0ec" strokeWidth="1.2" opacity="0.88" />
                    <circle cx="0" cy="0" r="4" fill="#eefcff" />
                  </g>
                </g>

                {/* Flare orb #2: warm coral-amber orb counter-orbiting inner ellipse (28s CCW) */}
                <g>
                  <animateMotion
                    dur="28s"
                    repeatCount="indefinite"
                    begin="-15s"
                    path={ELLIPSE_ORBIT_INNER}
                  />
                  <g>
                    <animate
                      attributeName="opacity"
                      values="1;0.62;0.24;0.62;1"
                      keyTimes="0;0.25;0.5;0.75;1"
                      dur="28s"
                      begin="-15s"
                      repeatCount="indefinite"
                    />
                    <animateTransform
                      attributeName="transform"
                      type="scale"
                      values="1.06;0.92;0.76;0.92;1.06"
                      keyTimes="0;0.25;0.5;0.75;1"
                      dur="28s"
                      begin="-15s"
                      repeatCount="indefinite"
                    />
                    <circle cx="0" cy="0" r="28" fill="url(#amberNodeFlare)" />
                    <circle cx="0" cy="0" r="18" fill="none" stroke="#ed6748" strokeWidth="1.2" strokeDasharray="16 8" opacity="0.92" />
                    <circle cx="0" cy="0" r="5" fill="#fff7e2" />
                  </g>
                </g>

                {/* Flare orb #3: warm amber/cyan-ring orb orbiting outer coral ellipse (60s clockwise) */}
                <g>
                  <animateMotion
                    dur="60s"
                    repeatCount="indefinite"
                    begin="-36s"
                    path={ELLIPSE_ORBIT_CORAL}
                  />
                  <g>
                    <animate
                      attributeName="opacity"
                      values="1;0.62;0.24;0.62;1"
                      keyTimes="0;0.25;0.5;0.75;1"
                      dur="60s"
                      begin="-36s"
                      repeatCount="indefinite"
                    />
                    <animateTransform
                      attributeName="transform"
                      type="scale"
                      values="1.06;0.92;0.76;0.92;1.06"
                      keyTimes="0;0.25;0.5;0.75;1"
                      dur="60s"
                      begin="-36s"
                      repeatCount="indefinite"
                    />
                    <circle cx="0" cy="0" r="28" fill="url(#amberNodeFlare)" />
                    <circle cx="0" cy="0" r="19" fill="none" stroke="#4bd0ec" strokeWidth="1.2" opacity="0.8" />
                    <circle cx="0" cy="0" r="4.5" fill="#fff6de" />
                  </g>
                </g>
              </g>
            </g>

            {/* Lower-left coral-orange and cyan hex cluster accent */}
            <g transform="translate(36, 446)" opacity="0.9">
              <polygon
                points="18,0 36,10 36,30 18,40 0,30 0,10"
                fill="rgba(60,201,232,0.24)"
                stroke="#4bd0ec"
                strokeWidth="1.3"
              />
              <polygon
                points="58,0 76,10 76,30 58,40 40,30 40,10"
                fill="rgba(237,103,72,0.22)"
                stroke="#ed6748"
                strokeWidth="1.3"
              />
              <polygon
                points="38,34 56,44 56,64 38,74 20,64 20,44"
                fill="rgba(43,149,255,0.2)"
                stroke="#2b95ff"
                strokeWidth="1.2"
              />
              <line x1="76" y1="20" x2="144" y2="20" stroke="#ed6748" strokeWidth="1.5" opacity="0.88" />
              <line x1="56" y1="54" x2="128" y2="54" stroke="#4bd0ec" strokeWidth="1.2" opacity="0.75" />
            </g>
          </g>

          {/* Horizontal Coral-Orange / Cyan Cyberpunk Data-Tear Glitch Slices */}
          <g
            key={`slices-${glitchKey}`}
            className={sliceClass}
            style={{ mixBlendMode: "screen" }}
          >
            <rect x="44" y="218" width="168" height="3.5" fill="#4bd0ec" opacity="0.85" />
            <rect x="218" y="220" width="194" height="2.5" fill="#ed6748" opacity="0.92" />
            <rect x="92" y="297" width="276" height="4" fill="#ed6748" opacity="0.7" />
            <rect x="108" y="301" width="260" height="3" fill="#4bd0ec" opacity="0.78" />
            <rect x="148" y="366" width="212" height="3" fill="#4bd0ec" opacity="0.82" />
            <rect x="122" y="369" width="140" height="2" fill="#ed6748" opacity="0.9" />
          </g>
        </svg>
      </div>

      {/* Bottom accent bar: cyan micro-grid + glowing angled coral-orange slash bars */}
      <div className="relative z-10 flex items-center justify-between gap-4 border-t border-[#3cc9e8]/18 bg-[#05090e]/85 px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="grid grid-cols-3 gap-1" aria-hidden="true">
            <span className="h-2.5 w-2 bg-[#4bd0ec] shadow-[0_0_8px_rgba(75,208,236,0.7)]" />
            <span className="h-2.5 w-2 bg-[#2b95ff]/80" />
            <span className="h-2.5 w-2 bg-[#ed6748]/85" />
            <span className="h-2.5 w-2 bg-[#3cc9e8]/45" />
            <span className="h-2.5 w-2 bg-[#ddf4f9]/90" />
            <span className="h-2.5 w-2 bg-[#4bd0ec]/70" />
          </div>
          <div className="font-mono text-[9px] leading-tight tracking-[0.18em]">
            <div className="chroma-white">ORBITAL CORE</div>
            <div className="text-[#ed6748]/90">SYNC // GLITCH-LOCK</div>
          </div>
        </div>

        <div className="flex items-center gap-2" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((idx) => (
            <span
              key={idx}
              className="h-7 w-2.5 -skew-x-[24deg] bg-[#ed6748] shadow-[0_0_12px_rgba(237,103,72,0.55)]"
              style={{ opacity: 0.42 + idx * 0.11 }}
            />
          ))}
        </div>
      </div>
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
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [activeGlitch, setActiveGlitch] = useState<GlitchVariant | null>(null);
  const [glitchKey, setGlitchKey] = useState(0);
  const lastVariantRef = useRef<GlitchVariant | null>(null);
  const lastTriggerAtRef = useRef<number>(0);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    };
  }, []);

  const triggerRandomGlitch = useCallback((minIntervalMs: number) => {
    const now = Date.now();
    if (now - lastTriggerAtRef.current < minIntervalMs) return;
    lastTriggerAtRef.current = now;

    const candidates = GLITCH_VARIANTS.filter(
      (v) => v.id !== lastVariantRef.current
    );
    const picked = candidates[Math.floor(Math.random() * candidates.length)];
    lastVariantRef.current = picked.id;

    setActiveGlitch(picked.id);
    setGlitchKey((prev) => prev + 1);

    if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = setTimeout(() => {
      setActiveGlitch(null);
    }, picked.durationMs);
  }, []);

  const handleEnterGlitch = useCallback(
    () => triggerRandomGlitch(160),
    [triggerRandomGlitch]
  );

  const handleMoveGlitch = useCallback(
    () => triggerRandomGlitch(400),
    [triggerRandomGlitch]
  );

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
    <div className="fui-chroma-grid relative flex min-h-screen w-full items-center justify-center p-4 sm:p-6 lg:p-10">
      <div className="fui-grunge-overlay" aria-hidden="true" />
      <div className="fui-grain-layer" aria-hidden="true" />

      {/* Large Commanding Centered FUI Auth Console */}
      <main className="fui-zone relative z-10 grid w-full max-w-[1160px] grid-cols-1 overflow-hidden md:min-h-[660px] md:grid-cols-[430px_minmax(0,1fr)] lg:min-h-[700px] lg:grid-cols-[500px_minmax(0,1fr)]">
        {/* Left Orbital Astrolabe Panel */}
        <div className="hidden md:block">
          <OrbitalAstrolabePanel
            activeGlitch={activeGlitch}
            glitchKey={glitchKey}
            onEnterGlitch={handleEnterGlitch}
            onMoveGlitch={handleMoveGlitch}
          />
        </div>

        {/* Right Primary Access Gate Column */}
        <section className="flex flex-col justify-between p-8 sm:p-12 lg:p-14">
          <div>
            {/* Minimal Top Status Bar */}
            <div className="flex items-center justify-between gap-3">
              <div className="fui-white-pill rounded-[2px] px-3.5 py-1 font-mono text-[11px] font-semibold tracking-[0.22em]">
                CT // A25X
              </div>
              <div className="flex items-center gap-2.5 font-mono text-[11px] tracking-[0.22em] text-[#ed6748]">
                <span className="h-2.5 w-2.5 rounded-full bg-[#ed6748] animate-fui-pulse" />
                <span>GATE LOCKED</span>
              </div>
            </div>

            {/* Large Hero Heading */}
            <div className="mt-10">
              <h1 className="chroma-teal font-sans text-4xl font-light tracking-[0.2em] sm:text-5xl lg:text-[54px] lg:leading-[1.08]">
                CONTROL TOWER
              </h1>
              <p className="mt-4 max-w-lg font-sans text-base leading-relaxed text-[#8ba2a8] sm:text-lg">
                Sign in with authorized account to access control tower.
              </p>
            </div>

            <div className="fui-hairline my-9" />

            {/* Alert Banner (only shown when an error or missing config exists) */}
            {activeError && (
              <div
                role="alert"
                className="mb-6 border border-[#ed6748]/60 bg-[#1b0f0d]/90 p-5"
              >
                <div className="font-mono text-xs font-semibold tracking-[0.18em] text-[#ed6748]">
                  {activeError.title}
                </div>
                <p className="mt-1.5 font-mono text-xs leading-relaxed text-[#d4aba3]">
                  {activeError.detail}
                </p>

                {!configured && missingEnvVars.length > 0 && (
                  <div className="mt-3 border-t border-[#ed6748]/25 pt-2.5 font-mono text-[11px] text-[#789198]">
                    <div>Missing: {missingEnvVars.join(", ")}</div>
                    <div className="mt-1 break-all text-[#3cc9e8]">{callbackUrl}</div>
                  </div>
                )}
              </div>
            )}

            {/* Oversized Tactical Module Stack inspired by XR 105 & XR 233 [INT] */}
            <div className="space-y-5">
              {/* Row 8: Outlined Dark Clearance Strip */}
              <div className="flex items-center gap-4">
                <div className="fui-chamfer flex flex-1 items-center justify-between gap-4 border border-[#ed6748]/45 bg-[#0a0f14]/90 p-3.5 pr-4 shadow-[inset_0_0_28px_rgba(0,0,0,0.78)]">
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="fui-chamfer flex h-14 w-14 shrink-0 items-center justify-center bg-[#ed6748] shadow-[0_0_18px_rgba(237,103,72,0.38)]">
                      <TacticalGlyph />
                    </div>
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] tracking-[0.2em] text-[#ed6748]">
                        CLEARANCE NODE // OIDC
                      </div>
                      <div className="truncate font-sans text-lg font-semibold tracking-[0.15em] text-[#e4f6fa] sm:text-xl">
                        ALLICINLABS.COM
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 font-mono text-[10px] tracking-[0.14em] text-[#789198]">
                        <span>TLS 1.3</span>
                        <span className="text-[#ed6748]/60">•</span>
                        <span>PKCE S256</span>
                        <span className="text-[#ed6748]/60">•</span>
                        <span className="text-[#3cc9e8]">READY</span>
                      </div>
                    </div>
                  </div>

                  {/* Inset vertical luminous cyan meter bar */}
                  <div className="flex h-14 w-5 shrink-0 flex-col justify-end border border-[#3cc9e8]/30 bg-[#05080b] p-0.5">
                    <span className="h-8 w-full bg-[#4bd0ec] shadow-[0_0_12px_rgba(75,208,236,0.75)]" />
                  </div>
                </div>

                {/* Floating coral index numeral */}
                <span
                  className="chroma-red hidden w-8 text-right font-sans text-3xl font-medium tracking-[0.06em] sm:inline-block"
                  aria-hidden="true"
                >
                  8
                </span>
              </div>

              {/* Row 9: Solid Inverted Luminous Coral-Salmon Primary Action Button */}
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  onMouseEnter={handleEnterGlitch}
                  onMouseMove={handleMoveGlitch}
                  onFocus={handleEnterGlitch}
                  disabled={!configured || isRedirecting}
                  className={`fui-chamfer group flex flex-1 items-center justify-between gap-4 p-4 pr-4 text-left transition-all ${
                    configured
                      ? "cursor-pointer bg-[#ed6748] text-[#080b0e] shadow-[0_0_32px_rgba(237,103,72,0.32)] hover:bg-[#f47557] hover:shadow-[0_0_44px_rgba(237,103,72,0.5)] active:translate-y-[1px]"
                      : "cursor-not-allowed border border-[#3cc9e8]/20 bg-[#0d141a] text-[#556a75]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <span
                      className={`fui-chamfer flex h-16 w-16 shrink-0 items-center justify-center transition-colors ${
                        configured
                          ? "bg-[#090e13] shadow-[inset_0_0_14px_rgba(60,201,232,0.2)] group-hover:bg-[#0d1720]"
                          : "bg-[#080b0e]"
                      }`}
                    >
                      <GoogleGlyph className="h-8 w-8" />
                    </span>

                    <div className="min-w-0">
                      <div
                        className={`font-mono text-[10px] font-semibold tracking-[0.2em] ${
                          configured ? "text-[#080b0e]/75" : "text-[#556a75]"
                        }`}
                      >
                        OPERATOR AUTHENTICATION
                      </div>
                      <div
                        className={`mt-0.5 truncate font-sans text-xl font-bold tracking-[0.14em] sm:text-2xl ${
                          configured ? "text-[#080b0e]" : "text-[#556a75]"
                        }`}
                      >
                        {isRedirecting ? "REDIRECTING..." : "SIGN IN WITH GOOGLE"}
                      </div>
                    </div>
                  </div>

                  {/* Signature inset luminous sky-cyan vertical bar */}
                  <span
                    className={`flex h-14 w-5 shrink-0 flex-col justify-center p-0.5 ${
                      configured ? "bg-[#090e13]" : "border border-[#3cc9e8]/20 bg-[#05080b]"
                    }`}
                    aria-hidden="true"
                  >
                    <span
                      className={`w-full transition-all ${
                        configured
                          ? isRedirecting
                            ? "h-full bg-[#ddf4f9] animate-fui-pulse shadow-[0_0_14px_#ddf4f9]"
                            : "h-10 bg-[#4bd0ec] shadow-[0_0_14px_rgba(75,208,236,0.9)] group-hover:h-full"
                          : "h-2 bg-[#ed6748]/40"
                      }`}
                    />
                  </span>
                </button>

                {/* Floating coral index numeral */}
                <span
                  className="chroma-red hidden w-8 text-right font-sans text-3xl font-medium tracking-[0.06em] sm:inline-block"
                  aria-hidden="true"
                >
                  9
                </span>
              </div>
            </div>
          </div>

          {/* Subtle Footer */}
          <div className="mt-10 flex items-center justify-between border-t border-[#3cc9e8]/15 pt-5 font-mono text-[11px] tracking-[0.18em] text-[#52646b]">
            <span>GOOGLE OAUTH 2.0</span>
            <span className="text-[#3cc9e8]/75">ENCRYPTED SESSION</span>
          </div>
        </section>
      </main>
    </div>
  );
}
