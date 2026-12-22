"use client";

import type { CommandTab, CommandTabId } from "./types";

interface TopCommandBarProps {
  tabs: CommandTab[];
  activeTab: CommandTabId;
  onSelectTab: (id: CommandTabId) => void;
  screenVersion: string;
  utcTime: string;
  isLive: boolean;
  onToggleLive: () => void;
}

export function TopCommandBar({
  tabs,
  activeTab,
  onSelectTab,
  screenVersion,
  utcTime,
  isLive,
  onToggleLive,
}: TopCommandBarProps) {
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
            <span className="h-4 w-4 border-2 border-[#2ee0b8]/75" />
            <span className="h-4 w-4 border-2 border-[#b7c9cd]/65" />
            <span className="h-4 w-1.5 bg-[#2ee0b8]" />
            <span className="h-4 w-1 bg-[#2ee0b8]/35" />
          </div>

          {/* Minimalist Hairline Navigation Tabs */}
          <nav className="flex flex-wrap items-center gap-1.5 border-l border-[#2ee0b8]/20 pl-3">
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
                        ? "border-[#f05630]/80 bg-[#f05630]/12 text-[#f05630]"
                        : "border-[#2ee0b8]/80 bg-[#2ee0b8]/10 text-[#eef5f6]"
                      : "border-transparent bg-transparent text-[#5e737a] hover:border-[#2ee0b8]/25 hover:text-[#a8c4c9]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 ${
                      isActive
                        ? isRedAccent
                          ? "bg-[#f05630]"
                          : "bg-[#2ee0b8]"
                        : "bg-[#2b3b40] group-hover:bg-[#2ee0b8]/60"
                    }`}
                  />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Minimal Terminal Port Metadata + Live Toggle */}
        <div className="flex flex-wrap items-center justify-between gap-4 xl:justify-end">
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
                ? "border-[#2ee0b8]/50 bg-[#071413] text-[#2ee0b8]"
                : "border-[#f05630]/60 bg-[#170907] text-[#f05630]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLive ? "bg-[#2ee0b8] animate-fui-pulse" : "bg-[#f05630]"
              }`}
            />
            {isLive ? "SYNC LIVE" : "PAUSED"}
          </button>
        </div>
      </div>

      {/* Chromatic Split Hairline Underline */}
      <div className="mt-3 flex items-center gap-2">
        <span className="h-1.5 w-1.5 rounded-full border border-[#2ee0b8]/70" />
        <div className="fui-hairline flex-1" />
        <span className="h-1.5 w-1.5 rounded-full bg-[#eef5f6]/80" />
      </div>
    </header>
  );
}
