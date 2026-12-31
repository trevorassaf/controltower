"use client";

import Link from "next/link";
import type { SessionUser } from "@/lib/auth";
import type { CommandTab, CommandTabId } from "./types";

interface TopCommandBarProps {
  tabs: CommandTab[];
  activeTab: CommandTabId;
  onSelectTab: (id: CommandTabId) => void;
  screenVersion: string;
  utcTime: string;
  isLive: boolean;
  onToggleLive: () => void;
  user: SessionUser;
  isSigningOut: boolean;
  onSignOut: () => void;
}

function getInitials(name: string, email: string): string {
  const source = name.trim() || email.trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function TopCommandBar({
  tabs,
  activeTab,
  onSelectTab,
  screenVersion,
  utcTime,
  isLive,
  onToggleLive,
  user,
  isSigningOut,
  onSignOut,
}: TopCommandBarProps) {
  const initials = getInitials(user.name, user.email);
  return (
    <header className="mb-4 pb-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        {/* Left: Luminous White Tag + Geometric Outlined Squares (from red-blue-dashboard-2.jpg) */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="fui-white-pill rounded-[2px] px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.2em]">
            CT / 0.873.2 // PL.98
          </div>

          {/* Signature geometric status glyphs: hollow teal square, hollow white square, mint bar */}
          <div className="hidden items-center gap-2 sm:flex" aria-hidden="true">
            <span className="h-4 w-4 border-2 border-[#3cc9e8]/75" />
            <span className="h-4 w-4 border-2 border-[#b7c9cd]/65" />
            <span className="h-4 w-1.5 bg-[#3cc9e8]" />
            <span className="h-4 w-1 bg-[#3cc9e8]/35" />
          </div>

          {/* Minimalist Hairline Navigation Tabs */}
          <nav className="flex flex-wrap items-center gap-1.5 border-l border-[#3cc9e8]/20 pl-3">
            {tabs.map((tab) => {
              const isActive = tab.id === activeTab;
              const isRedAccent = tab.accent === "red" || tab.accent === "solid-red";

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onSelectTab(tab.id)}
                  className={`group relative flex items-center gap-1.5 border px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] transition-all ${
                    isActive
                      ? isRedAccent
                        ? "border-[#ed6748]/80 bg-[#ed6748]/12 text-[#ed6748]"
                        : "border-[#3cc9e8]/80 bg-[#3cc9e8]/10 text-[#ddf4f9]"
                      : "border-transparent bg-transparent text-[#5e737a] hover:border-[#3cc9e8]/25 hover:text-[#a8c4c9]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 ${
                      isActive
                        ? isRedAccent
                          ? "bg-[#ed6748]"
                          : "bg-[#3cc9e8]"
                        : "bg-[#2b3b40] group-hover:bg-[#3cc9e8]/60"
                    }`}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}

            <Link
              href="/vocab"
              className="ml-1 flex items-center gap-1.5 border border-[#ed6748]/65 bg-[#ed6748]/12 px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ffb19d] transition-all hover:bg-[#ed6748] hover:text-[#05080a]"
            >
              <span className="h-1.5 w-1.5 bg-[#ed6748]" />
              <span>MIND // VOCAB</span>
            </Link>

            <Link
              href="/groceries"
              className="flex items-center gap-1.5 border border-[#3cc9e8]/65 bg-[#3cc9e8]/12 px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] text-[#ddf4f9] transition-all hover:bg-[#3cc9e8] hover:text-[#05080a]"
            >
              <span className="h-1.5 w-1.5 bg-[#3cc9e8]" />
              <span>PROVISIONS // GROCERIES</span>
            </Link>
          </nav>
        </div>

        {/* Right: Minimal Terminal Port Metadata + Live Toggle + Operator Identity */}
        <div className="flex flex-wrap items-center justify-between gap-3 xl:justify-end">
          <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.16em]">
            <span className="text-[#566b72]">TERMINAL PORT</span>
            <span className="chroma-teal">{screenVersion}</span>
            <span className="text-[#4a5c63]">|</span>
            <span className="text-[#789198]">{utcTime}</span>
          </div>

          <button
            type="button"
            onClick={onToggleLive}
            className={`flex items-center gap-2 border px-2.5 py-1 font-mono text-[10px] tracking-[0.18em] transition-colors ${
              isLive
                ? "border-[#3cc9e8]/50 bg-[#0a161c] text-[#3cc9e8]"
                : "border-[#ed6748]/60 bg-[#1c100e] text-[#ed6748]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLive ? "bg-[#3cc9e8] animate-fui-pulse" : "bg-[#ed6748]"
              }`}
            />
            {isLive ? "SYNC LIVE" : "PAUSED"}
          </button>

          {/* Authenticated Operator Identity + Sign Out */}
          <div className="flex items-center gap-2 border-l border-[#3cc9e8]/20 pl-3">
            <div
              className="flex items-center gap-2 border border-[#3cc9e8]/25 bg-[#091117]/90 px-2 py-0.5"
              title={`${user.name} (${user.email})`}
            >
              {user.picture ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.picture}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 border border-[#3cc9e8]/50 object-cover"
                />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center border border-[#3cc9e8]/50 bg-[#0c1a22] font-mono text-[9px] font-semibold text-[#ddf4f9]">
                  {initials}
                </span>
              )}
              <div className="hidden max-w-[140px] flex-col leading-none sm:flex">
                <span className="truncate font-mono text-[9px] tracking-[0.12em] text-[#ddf4f9]">
                  {user.name.toUpperCase()}
                </span>
                <span className="mt-0.5 truncate font-mono text-[8px] tracking-[0.08em] text-[#5e737a]">
                  {user.email}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              disabled={isSigningOut}
              className="cursor-pointer border border-[#ed6748]/40 bg-[#140c0b]/90 px-2.5 py-1 font-mono text-[10px] tracking-[0.16em] text-[#ed6748] transition-colors hover:border-[#ed6748] hover:bg-[#ed6748]/15 disabled:opacity-50"
            >
              {isSigningOut ? "EXIT..." : "SIGN OUT"}
            </button>
          </div>
        </div>
      </div>

      {/* Chromatic Split Hairline Underline */}
      <div className="mt-3 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full border border-[#3cc9e8]/70" />
        <div className="fui-hairline flex-1" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9]/80" />
      </div>
    </header>
  );
}
