"use client";

import type { CommandTab } from "./types";

interface DiagnosticsColumnProps {
  tab: CommandTab;
  dialIndex: number;
  onStepDial: (delta: number) => void;
  meterLeft: number;
  meterRight: number;
  onAdjustMeter: (side: "left" | "right") => void;
  tick: number;
}

const DIAL_CODES = ["A1", "A2", "A3", "A4", "B2", "C7"];

export function DiagnosticsColumn({
  tab,
  dialIndex,
  onStepDial,
  meterLeft,
  meterRight,
  onAdjustMeter,
  tick,
}: DiagnosticsColumnProps) {
  const dialCode =
    DIAL_CODES[((dialIndex % DIAL_CODES.length) + DIAL_CODES.length) % DIAL_CODES.length];
  const phase = (tick + dialIndex) % 6;

  const cyanCurve = `M 4 ${38 + (phase % 3) * 3} C 36 ${14 + phase}, 62 ${56 - phase}, 96 ${44 + (phase % 2) * 4} C 128 ${32 - phase}, 158 ${48}, 196 ${34 + phase}`;
  const redCurve = `M 4 ${48 - (phase % 3) * 2} C 34 ${62}, 58 ${22 + phase}, 92 ${28 - (phase % 2) * 3} C 124 ${36 + phase}, 162 ${24}, 196 ${46 - phase}`;

  const whiskers = [
    { x: 26, y1: 20, y2: 52, color: "#2ee0b8" },
    { x: 56, y1: 30, y2: 66, color: "#f05630" },
    { x: 88, y1: 12, y2: 50, color: "#f05630" },
    { x: 118, y1: 22, y2: 58, color: "#2ee0b8" },
    { x: 150, y1: 16, y2: 54, color: "#f05630" },
    { x: 178, y1: 26, y2: 60, color: "#2ee0b8" },
  ];

  return (
    <aside className="fui-zone flex flex-col justify-between gap-4 p-4">
      {/* Top: Sleek Light-Weight RX 23 + Twin Vermilion / White Block Meters */}
      <div>
        <div className="flex items-center justify-between font-mono text-[8px] tracking-[0.2em] text-[#52646b]">
          <span>TECH READ PARAMETER</span>
          <span className="text-[#2ee0b8]">CLICK TO TUNE</span>
        </div>

        <div className="mt-1.5 flex items-baseline justify-between">
          <div className="font-sans text-3xl font-light tracking-[0.12em]">
            <span className="chroma-red">RX</span>
            <span className="chroma-teal ml-1">23</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-[#2ee0b8]" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#eef5f6]/80" />
            <span className="h-1.5 w-1.5 rounded-full bg-[#f05630]" />
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onAdjustMeter("left")}
            className="border border-[#f05630]/20 bg-[#05080a]/90 p-2 text-left transition-colors hover:border-[#f05630]/55"
            title="Click to cycle vermilion meter level"
          >
            <div className="mb-1.5 flex items-center justify-between font-mono text-[8px] text-[#52646b]">
              <span>LED TERM</span>
              <span className="text-[#f05630]">{meterLeft}/6</span>
            </div>
            <div className="flex flex-col gap-1">
              {[6, 5, 4, 3, 2, 1].map((slot) => {
                const filled = slot <= meterLeft;
                return (
                  <div key={slot} className="grid grid-cols-2 gap-1">
                    <span
                      className={`h-3 transition-colors ${
                        filled ? "bg-[#e55331]" : "bg-[#0f161a]"
                      }`}
                    />
                    <span
                      className={`h-3 transition-colors ${
                        filled ? "bg-[#e55331]" : "bg-[#0f161a]"
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[8px] text-[#4c6066]">
              <span>P-21</span>
              <span>P-22</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onAdjustMeter("right")}
            className="border border-[#2ee0b8]/20 bg-[#05080a]/90 p-2 text-left transition-colors hover:border-[#2ee0b8]/55"
            title="Click to cycle white/teal meter level"
          >
            <div className="mb-1.5 flex items-center justify-between font-mono text-[8px] text-[#52646b]">
              <span>SYNC GAIN</span>
              <span className="text-[#2ee0b8]">{meterRight}/6</span>
            </div>
            <div className="flex flex-col gap-1">
              {[6, 5, 4, 3, 2, 1].map((slot) => {
                const filledRight = slot <= meterRight;
                const filledLeft = slot === 1 && meterRight >= 2;
                return (
                  <div key={slot} className="grid grid-cols-2 gap-1">
                    <span
                      className={`h-3 transition-colors ${
                        filledLeft ? "bg-[#2ee0b8]" : "bg-[#0f161a]"
                      }`}
                    />
                    <span
                      className={`h-3 transition-colors ${
                        filledRight ? "bg-[#e4f2f4]" : "bg-[#0f161a]"
                      }`}
                    />
                  </div>
                );
              })}
            </div>
            <div className="mt-1.5 flex justify-between font-mono text-[8px] text-[#4c6066]">
              <span>P-23</span>
              <span>P-24</span>
            </div>
          </button>
        </div>
      </div>

      {/* Middle: Minimalist Hairline Directional Reticle (A3 // R-66) */}
      <div className="relative flex flex-col items-center border-y border-[#2ee0b8]/14 py-3.5">
        <span className="absolute right-0 top-2 font-mono text-[8px] tracking-[0.16em] text-[#4c6066]">
          SD/GFX
        </span>
        <span className="absolute bottom-2 right-0 font-mono text-[8px] tracking-[0.16em] text-[#f05630]/80">
          R-66
        </span>

        <button
          type="button"
          onClick={() => onStepDial(1)}
          className="mb-1.5 flex h-5 w-7 items-center justify-center border border-[#2ee0b8]/45 bg-transparent font-mono text-[10px] text-[#2ee0b8] hover:bg-[#2ee0b8] hover:text-[#030506]"
          aria-label="Step dial up"
        >
          ^
        </button>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onStepDial(-1)}
            className="flex h-7 w-5 items-center justify-center border border-[#2ee0b8]/45 bg-transparent font-mono text-[10px] text-[#2ee0b8] hover:bg-[#2ee0b8] hover:text-[#030506]"
            aria-label="Step dial left"
          >
            &lt;
          </button>

          <div className="relative flex h-24 w-24 items-center justify-center">
            <svg viewBox="0 0 100 100" className="h-full w-full">
              <circle cx="50" cy="50" r="44" fill="none" stroke="#2ee0b8" strokeWidth="1.1" opacity="0.8" />
              <circle
                cx="50"
                cy="50"
                r="38"
                fill="none"
                stroke="#f05630"
                strokeWidth="1.6"
                strokeDasharray="48 70"
                transform="rotate(-118 50 50)"
              />
              <circle
                cx="50"
                cy="50"
                r="38"
                fill="none"
                stroke="#f05630"
                strokeWidth="1.6"
                strokeDasharray="48 70"
                transform="rotate(62 50 50)"
              />
            </svg>
            <div className="absolute text-center">
              <div className="chroma-white font-sans text-2xl font-light tracking-[0.16em]">
                {dialCode}
              </div>
              <div className="font-mono text-[8px] text-[#2ee0b8]/80">PORT</div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onStepDial(1)}
            className="flex h-7 w-5 items-center justify-center border border-[#2ee0b8]/45 bg-transparent font-mono text-[10px] text-[#2ee0b8] hover:bg-[#2ee0b8] hover:text-[#030506]"
            aria-label="Step dial right"
          >
            &gt;
          </button>
        </div>

        <button
          type="button"
          onClick={() => onStepDial(-1)}
          className="mt-1.5 flex h-5 w-7 items-center justify-center border border-[#2ee0b8]/45 bg-transparent font-mono text-[10px] text-[#2ee0b8] hover:bg-[#2ee0b8] hover:text-[#030506]"
          aria-label="Step dial down"
        >
          v
        </button>
      </div>

      {/* 5-Column Stepped Block Equalizer */}
      <div>
        <div className="mb-1.5 flex items-center justify-between font-mono text-[8px] tracking-[0.16em] text-[#52646b]">
          <span>SIGNAL SPECTRUM</span>
          <span className="text-[#2ee0b8]">C.06</span>
        </div>

        <div className="grid grid-cols-5 gap-1.5">
          {tab.eqLevels.map((baseLevel, colIdx) => {
            const dynamicLevel = Math.max(
              1,
              Math.min(
                6,
                baseLevel +
                  ((tick + colIdx) % 3 === 0 ? 1 : 0) -
                  ((tick + colIdx) % 4 === 0 ? 1 : 0)
              )
            );
            const isTealCol = colIdx === 4;
            const isWhiteCol = colIdx === 2;

            return (
              <div key={colIdx} className="flex flex-col gap-1">
                {[6, 5, 4, 3, 2, 1].map((slot) => {
                  const active = slot <= dynamicLevel;
                  let colorClass = "bg-[#0d1317]";
                  if (active) {
                    if (isTealCol) colorClass = "bg-[#2ee0b8]";
                    else if (isWhiteCol) colorClass = "bg-[#eef5f6]";
                    else colorClass = "bg-[#e55331]";
                  }
                  return (
                    <span
                      key={slot}
                      className={`h-2.5 w-full transition-colors duration-300 ${colorClass}`}
                    />
                  );
                })}
                <span className="mt-0.5 text-center font-mono text-[8px] text-[#4c6066]">
                  P-2{colIdx + 1}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom: P4 Dual-Trace Oscilloscope Graph */}
      <div className="border-t border-[#2ee0b8]/14 pt-3">
        <div className="mb-1.5 flex items-center justify-between">
          <div className="flex items-baseline gap-2">
            <span className="chroma-white font-sans text-xl font-light tracking-[0.12em]">
              P4
            </span>
            <span className="font-mono text-[9px] text-[#52646b]">5/24 | 7/63</span>
          </div>
          <span className="chroma-teal font-mono text-[9px] tracking-[0.16em]">
            SYSTEM UPD.
          </span>
        </div>

        <div className="fui-osc-grid border border-[#2ee0b8]/15 p-1">
          <svg viewBox="0 0 200 74" className="h-[70px] w-full">
            {whiskers.map((w, i) => (
              <line
                key={i}
                x1={w.x}
                y1={w.y1}
                x2={w.x}
                y2={w.y2}
                stroke={w.color}
                strokeWidth="1"
                opacity="0.65"
              />
            ))}
            <path d={redCurve} fill="none" stroke="#f05630" strokeWidth="1.5" />
            <path d={cyanCurve} fill="none" stroke="#2ee0b8" strokeWidth="1.5" />
          </svg>
        </div>

        {/* Bottom Hollow-Circle Slider Track */}
        <div className="mt-3 flex items-center gap-2">
          <span className="h-2 w-2 rounded-full border border-[#2ee0b8]/80" />
          <span className="h-px flex-1 bg-[#2ee0b8]/22" />
          <span className="h-2 w-2 rounded-full bg-[#eef5f6]/85" />
          <span className="h-px w-12 bg-[#f05630]/28" />
          <span className="h-2 w-2 rounded-full border border-[#f05630]/80" />
        </div>
      </div>
    </aside>
  );
}
