"use client";

import { useState } from "react";
import type { LiveFeedChannel, TacticalUnitRow } from "./types";

interface LiveFeedsColumnProps {
  feeds: LiveFeedChannel[];
  onToggleFeed: (id: string) => void;
  units: TacticalUnitRow[];
  selectedUnitId: string;
  onSelectUnit: (id: string) => void;
  tick: number;
}

const PORT_NODES = [
  { id: "p1", code: "STC-0340", label: "INGRESS", active: true },
  { id: "p2", code: "CT-1280", label: "DOCKER", active: true },
  { id: "p3", code: "CT-2040", label: "SSH BUS", active: false },
  { id: "p4", code: "GX-4410", label: "TELEM", active: true },
];

function buildEkgPath(active: boolean, phase: number) {
  if (!active) {
    return "M 0 28 L 165 28";
  }
  const shift = (phase % 3) * 4;
  return `M 0 28 L ${22 + shift} 28 L ${28 + shift} 22 L ${34 + shift} 34 L ${40 + shift} 8 L ${48 + shift} 42 L ${54 + shift} 28 L ${86 + shift} 28 L ${92 + shift} 23 L ${98 + shift} 33 L ${104 + shift} 12 L ${110 + shift} 40 L ${117 + shift} 28 L ${146 + shift} 28 L ${152 + shift} 20 L ${158 + shift} 36 L ${165 + shift} 10 L ${172 + shift} 36 L 188 28`;
}

export function LiveFeedsColumn({
  feeds,
  onToggleFeed,
  units,
  selectedUnitId,
  onSelectUnit,
  tick,
}: LiveFeedsColumnProps) {
  const [activePorts, setActivePorts] = useState<Record<string, boolean>>({
    p1: true,
    p2: true,
    p3: false,
    p4: true,
  });

  const togglePort = (id: string) => {
    setActivePorts((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <section className="flex flex-col gap-4">
      {/* HERO BLOCK: Direct homage to red-blue-dashboard-2.jpg ("A25X / SYNTHESIS PORT B3") */}
      <div className="fui-zone p-4">
        {/* Top luminous white pill + geometric glyph row */}
        <div className="flex items-center justify-between gap-2">
          <div className="fui-white-pill rounded-[2px] px-2.5 py-0.5 font-mono text-[9px] font-semibold tracking-[0.18em]">
            13 / 3.65.2 // PL. 98
          </div>
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="h-3.5 w-3.5 border border-[#3cc9e8]/70" />
            <span className="h-3.5 w-3.5 border border-[#b7c9cd]/55" />
            <span className="h-3.5 w-1.5 bg-[#3cc9e8]" />
          </div>
        </div>

        {/* Sleek Light-Weight Vermilion "A25X" + Vertical 4-Dot Telemetry Stack */}
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="chroma-red font-sans text-5xl font-light leading-none tracking-[0.1em] sm:text-[54px]">
            A25X
          </div>

          {/* 4 stacked micro status dots + micro port table */}
          <div className="flex items-center gap-3">
            <div className="flex flex-col gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#3cc9e8]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9]" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#ddf4f9]/75" />
              <span className="h-1.5 w-1.5 rounded-full bg-[#3cc9e8]" />
            </div>
            <div className="space-y-1 font-mono text-[8px] leading-none tracking-[0.14em]">
              <div className="text-[#8ba2a8]">SRV-1302-97</div>
              <div className="text-[#697e85]">NIC-482-84</div>
              <div className="text-[#3cc9e8]">BUS-SYNC 4.4</div>
              <div className="text-[#ddf4f9]/90">TERMINAL PORT</div>
            </div>
          </div>
        </div>

        {/* Subtitle: SYNTHESIS PORT B3 / NO. 990-22-2.11 */}
        <div className="mt-2.5">
          <div className="chroma-teal font-sans text-sm font-medium tracking-[0.22em]">
            SYNTHESIS PORT B3
          </div>
          <div className="chroma-white mt-0.5 font-mono text-[10px] tracking-[0.16em] opacity-85">
            NO. 990-22-2.11
          </div>
        </div>

        <div className="fui-hairline my-3.5" />

        {/* Signature 2x2 Diagonal-Wedge Mint-Teal Port Tiles (from red-blue-dashboard-2.jpg) */}
        <div className="grid grid-cols-2 gap-3">
          {PORT_NODES.map((port) => {
            const on = !!activePorts[port.id];
            return (
              <button
                key={port.id}
                type="button"
                onClick={() => togglePort(port.id)}
                className="group flex items-center gap-2.5 text-left focus:outline-none"
                title={`Toggle ${port.label} (${port.code})`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center transition-all ${
                    on ? "fui-port-tile-active" : "fui-port-tile opacity-45 hover:opacity-80"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      on
                        ? "bg-[#ddf4f9] shadow-[0_0_6px_#ddf4f9]"
                        : "bg-[#4f6369]"
                    }`}
                  />
                </span>
                <div className="min-w-0">
                  <div className="truncate font-mono text-[10px] font-medium tracking-[0.12em] text-[#b4c8cc] group-hover:text-[#ddf4f9]">
                    {port.code}
                  </div>
                  <div
                    className={`font-mono text-[8px] tracking-[0.16em] ${
                      on ? "text-[#3cc9e8]" : "text-[#52646b]"
                    }`}
                  >
                    {on ? `${port.label} // ON` : `${port.label} // OFF`}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Minimalist Hollow-Circle Track Rail (bottom of red-blue-dashboard-2.jpg) */}
        <div className="mt-4 flex items-center gap-1.5 pt-1">
          <span className="h-2 w-2 rounded-full border border-[#6e858c]" />
          <span className="h-px flex-1 bg-[#25363c]" />
          <span className="h-2 w-2 rounded-full border border-[#3cc9e8]/75" />
          <span className="h-px w-10 bg-[#25363c]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[#ed6748]/80" />
        </div>
      </div>

      {/* Minimalist Dark Live Feeds (recessed frameless EKG strips) */}
      <div className="fui-zone divide-y divide-[#3cc9e8]/10">
        {feeds.map((feed, idx) => {
          const liveBpm = feed.active
            ? feed.bpm + Math.round(Math.sin(tick * 0.9 + idx) * 4)
            : 0;

          return (
            <div key={feed.id} className="p-3">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[9px] tracking-[0.16em]">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      feed.active ? "bg-[#ed6748] animate-fui-pulse" : "bg-[#4d2720]"
                    }`}
                  />
                  <span className="text-[#8ba2a8]">
                    {feed.num} {"//"} {feed.operator}
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className={feed.active ? "chroma-teal" : "chroma-red"}>
                    {liveBpm} REQ/M
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleFeed(feed.id)}
                    className="border border-[#3cc9e8]/25 px-1.5 py-0.5 text-[8px] text-[#72a6b8] hover:border-[#3cc9e8] hover:text-[#ddf4f9]"
                  >
                    {feed.active ? "MUTE" : "ON"}
                  </button>
                </div>
              </div>

              <div className="fui-osc-grid border border-[#3cc9e8]/12 px-1.5 py-0.5">
                <svg viewBox="0 0 200 50" className="h-11 w-full">
                  <path
                    d={buildEkgPath(feed.active, tick + idx)}
                    fill="none"
                    stroke={feed.active ? "#3cc9e8" : "#254552"}
                    strokeWidth={feed.active ? "1.4" : "1"}
                  />
                  {feed.active && <circle cx="188" cy="28" r="1.8" fill="#ddf4f9" />}
                </svg>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sleek Vermilion Unit Selectors */}
      <div className="fui-zone space-y-2 p-3">
        <div className="flex items-center justify-between font-mono text-[8px] tracking-[0.2em] text-[#52646b]">
          <span>DEPLOY NODES // US-WEST1-B</span>
          <span className="text-[#ed6748]">SELECT</span>
        </div>

        {units.map((unit) => {
          const isSelected = unit.id === selectedUnitId;
          return (
            <button
              key={unit.id}
              type="button"
              onClick={() => onSelectUnit(unit.id)}
              className={`fui-chamfer flex w-full items-center justify-between border px-2.5 py-2 text-left transition-all ${
                isSelected
                  ? "border-[#ed6748] bg-[#ed6748]/16 text-[#ddf4f9]"
                  : "border-[#ed6748]/25 bg-[#06090b]/80 text-[#9b6154] hover:border-[#ed6748]/60 hover:text-[#e39b8c]"
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className={`font-mono text-xs font-semibold ${
                    isSelected ? "chroma-red" : "text-[#7a3c2e]"
                  }`}
                >
                  0{unit.index}
                </span>
                <div>
                  <div className="font-sans text-xs font-medium tracking-[0.16em]">
                    {unit.title}
                  </div>
                  <div className="font-mono text-[8px] tracking-[0.14em] text-[#586c73]">
                    {unit.subtitle}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[9px] text-[#3cc9e8]">{unit.charge}%</span>
                <span
                  className={`h-4 w-1 ${
                    isSelected ? "bg-[#3cc9e8]" : "bg-[#203335]"
                  }`}
                />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
