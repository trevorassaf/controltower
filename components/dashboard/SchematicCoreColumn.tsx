"use client";

import type { CommandTab, TreadPair } from "./types";

interface SchematicCoreColumnProps {
  tab: CommandTab;
  treads: TreadPair[];
  selectedUnitTitle: string;
  coreBoost: number;
  onPulseCore: () => void;
  tick: number;
}

function HairlineRing({
  value,
  label,
  tag,
}: {
  value: number;
  label: string;
  tag: string;
}) {
  const outerCirc = 2 * Math.PI * 30;
  const midCirc = 2 * Math.PI * 22;
  const tealDash = (value / 100) * outerCirc * 0.56;
  const redDash = ((100 - value * 0.35) / 100) * midCirc * 0.42;

  return (
    <div className="flex flex-col items-center">
      <div className="mb-1 flex w-full items-center justify-between font-mono text-[8px] text-[#4c6066]">
        <span>{label}</span>
        <span className="text-[#8ba5ab]">{value}%</span>
      </div>
      <svg viewBox="0 0 80 80" className="h-[74px] w-[74px] select-none">
        <circle cx="40" cy="40" r="30" fill="none" stroke="rgba(60,201,232,0.1)" strokeWidth="3.5" />
        <circle cx="40" cy="40" r="22" fill="none" stroke="rgba(237,103,72,0.1)" strokeWidth="2.5" />
        <circle cx="40" cy="40" r="13" fill="rgba(4,7,9,0.9)" stroke="rgba(60,201,232,0.22)" strokeWidth="0.8" />

        <circle
          cx="40"
          cy="40"
          r="30"
          fill="none"
          stroke="#3cc9e8"
          strokeWidth="3.5"
          strokeDasharray={`${tealDash.toFixed(1)} ${outerCirc.toFixed(1)}`}
          transform="rotate(-110 40 40)"
        />
        <circle
          cx="40"
          cy="40"
          r="30"
          fill="none"
          stroke="#ed6748"
          strokeWidth="3.5"
          strokeDasharray={`22 ${outerCirc.toFixed(1)}`}
          transform="rotate(140 40 40)"
        />

        <circle
          cx="40"
          cy="40"
          r="22"
          fill="none"
          stroke="#ed6748"
          strokeWidth="2.2"
          strokeDasharray={`${redDash.toFixed(1)} ${midCirc.toFixed(1)}`}
          transform="rotate(-35 40 40)"
        />
        <circle
          cx="40"
          cy="40"
          r="22"
          fill="none"
          stroke="#ddf4f9"
          strokeWidth="2"
          strokeDasharray={`14 ${midCirc.toFixed(1)}`}
          transform="rotate(115 40 40)"
        />

        <text
          x="40"
          y="43"
          textAnchor="middle"
          fill="#d2e3e6"
          fontSize="8.5"
          fontFamily="var(--font-jetbrains-mono), monospace"
          fontWeight="500"
        >
          {tag}
        </text>
      </svg>
    </div>
  );
}

export function SchematicCoreColumn({
  tab,
  treads,
  selectedUnitTitle,
  coreBoost,
  onPulseCore,
  tick,
}: SchematicCoreColumnProps) {
  const displayCore = Math.min(99, tab.coreValue + coreBoost);
  const [rxPrefix, rxNum] = tab.rxCode.split(" ");
  const waveShift = (tick % 4) * 3;

  return (
    <main className="fui-zone flex flex-col justify-between gap-5 p-4 sm:p-5">
      {/* Top Minimalist Header: Sleek Light-Weight RX Display + Micro Metrics */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 font-mono text-[9px] tracking-[0.22em] text-[#556b72]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#3cc9e8]" />
            <span>PROCESSING DATA</span>
            <span className="text-[#2b3c42]">{"//"}</span>
            <span className="text-[#9cb4b9]">{selectedUnitTitle}</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[9px] tracking-[0.16em]">
            <span className="text-[#3cc9e8]">SYNC 99.98%</span>
            <span className="text-[#36484e]">|</span>
            <span className="text-[#ed6748]">ER-R 00</span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div className="flex items-baseline gap-3">
            <span className="chroma-red font-sans text-5xl font-light leading-none tracking-[0.12em]">
              {rxPrefix}
            </span>
            <span className="chroma-teal font-sans text-5xl font-light leading-none tracking-[0.1em]">
              {rxNum}
            </span>
            <div className="ml-2 hidden flex-col gap-1 pb-1 font-mono text-[8px] tracking-[0.16em] text-[#5c7178] sm:flex">
              <span>LAYER 08.05.44.5</span>
              <span className="text-[#3cc9e8]/80">GCP // US-WEST1-B</span>
            </div>
          </div>

          {/* Micro horizontal status indicator bars (red-blue-dashboard-2 upper-right motif) */}
          <div className="grid grid-cols-2 gap-x-5 gap-y-1.5 font-mono text-[8px] tracking-[0.14em]">
            {[
              { k: "PORT 80", tone: "teal" },
              { k: "PORT 443", tone: "white" },
              { k: "DOCKER", tone: "teal" },
              { k: "BRIDGE", tone: "red" },
            ].map((item) => (
              <div key={item.k} className="flex items-center gap-2">
                <span
                  className={`h-[3px] w-4 ${
                    item.tone === "red"
                      ? "bg-[#ed6748]"
                      : item.tone === "white"
                      ? "bg-[#ddf4f9]/85"
                      : "bg-[#3cc9e8]"
                  }`}
                />
                <span className="text-[#697f86]">{item.k}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="fui-hairline mt-3.5" />
      </div>

      {/* Hero Center Schematic: Airy Wireframe X-Core + Crossed-X Blueprint Bay */}
      <div className="grid grid-cols-1 items-center gap-5 md:grid-cols-[135px_minmax(0,1fr)_135px]">
        {/* Left Frameless Node Labels */}
        <div className="flex flex-col justify-between gap-6">
          <div>
            <div className="font-mono text-[8px] tracking-[0.18em] text-[#4c6066]">
              NODE 08.1 // TX
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="fui-port-tile-active flex h-6 w-6 shrink-0 items-center justify-center">
                <span className="h-1 w-1 rounded-full bg-[#ddf4f9]" />
              </span>
              <span className="chroma-teal font-mono text-[11px] tracking-[0.12em]">
                ID 08.1
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[8px] text-[#566b72]">
              <span className="h-1 w-4 bg-[#ed6748]" />
              <span>F-22 / F-31</span>
            </div>
          </div>

          <div>
            <div className="font-mono text-[8px] tracking-[0.18em] text-[#4c6066]">
              NODE 01.4 // RX
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="fui-port-tile flex h-6 w-6 shrink-0 items-center justify-center">
                <span className="h-1 w-1 rounded-full bg-[#ddf4f9]" />
              </span>
              <span className="chroma-white font-mono text-[11px] tracking-[0.12em]">
                ID 01.4
              </span>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5 font-mono text-[8px] text-[#ed6748]/85">
              <span className="h-1 w-4 bg-[#3cc9e8]" />
              <span>F-08 ACTIVE</span>
            </div>
          </div>
        </div>

        {/* Center Wireframe X-Pod & Sleek Luminous Hex Core */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onPulseCore}
            className="group relative flex items-center justify-center focus:outline-none"
            title="Click to pulse core telemetry"
          >
            <svg viewBox="0 0 260 160" className="h-40 w-full max-w-[260px] select-none">
              {/* Hairline chromatic connector traces */}
              <line x1="0" y1="42" x2="54" y2="42" stroke="#3cc9e8" strokeWidth="0.9" opacity="0.55" />
              <line x1="0" y1="118" x2="54" y2="118" stroke="#ed6748" strokeWidth="0.9" opacity="0.55" />
              <line x1="206" y1="42" x2="260" y2="42" stroke="#3cc9e8" strokeWidth="0.9" opacity="0.45" />
              <line x1="206" y1="118" x2="260" y2="118" stroke="#3cc9e8" strokeWidth="0.9" opacity="0.45" />

              {/* Outer fine vermilion X-frame */}
              <path
                d="M 52 26 C 60 14, 78 16, 92 28 L 114 46 L 146 46 L 168 28 C 182 16, 200 14, 208 26 C 216 38, 212 54, 198 64 L 180 80 L 198 96 C 212 106, 216 122, 208 134 C 200 146, 182 144, 168 132 L 146 114 L 114 114 L 92 132 C 78 144, 60 146, 52 134 C 44 122, 48 106, 62 96 L 80 80 L 62 64 C 48 54, 44 38, 52 26 Z"
                fill="rgba(5, 8, 10, 0.7)"
                stroke="#ed6748"
                strokeWidth="1.6"
                className="transition-colors group-hover:fill-[#0c1215]"
              />

              {/* Subtle offset chromatic cyan ghost path */}
              <path
                d="M 53 27 C 61 15, 79 17, 93 29 L 115 47 L 147 47 L 169 29 C 183 17, 201 15, 209 27 C 217 39, 213 55, 199 65 L 181 81 L 199 97 C 213 107, 217 123, 209 135 C 201 147, 183 145, 169 133 L 147 115 L 115 115 L 93 133 C 79 145, 61 147, 53 135 C 45 123, 49 107, 63 97 L 81 81 L 63 65 C 49 55, 45 39, 53 27 Z"
                fill="none"
                stroke="#3cc9e8"
                strokeWidth="0.6"
                opacity="0.32"
              />

              {/* Top-left hollow mint-teal terminal ring */}
              <circle cx="68" cy="38" r="10" fill="#030506" stroke="#3cc9e8" strokeWidth="1.6" />
              <circle cx="68" cy="38" r="2.5" fill="#ddf4f9" />

              {/* Subtle corner nodes */}
              <circle cx="192" cy="38" r="4.5" fill="#030506" stroke="#ed6748" strokeWidth="1.2" />
              <circle cx="68" cy="122" r="4.5" fill="#030506" stroke="#ed6748" strokeWidth="1.2" />
              <circle cx="192" cy="122" r="4.5" fill="#030506" stroke="#3cc9e8" strokeWidth="1.2" />

              {/* Wireframe Mint-Teal Hexagon Core with crisp light-weight readout */}
              <polygon
                points="106,48 154,48 172,80 154,112 106,112 88,80"
                fill="rgba(60, 201, 232, 0.08)"
                stroke="#3cc9e8"
                strokeWidth="1.6"
                className="origin-center transition-transform duration-200 group-hover:scale-[1.03]"
              />
              <text
                x="130"
                y="86"
                textAnchor="middle"
                fill="#ddf4f9"
                fontSize="28"
                fontWeight="300"
                fontFamily="var(--font-chakra), sans-serif"
                letterSpacing="2"
              >
                {displayCore}
              </text>
              <text
                x="130"
                y="102"
                textAnchor="middle"
                fill="#3cc9e8"
                fontSize="8.5"
                fontWeight="500"
                fontFamily="var(--font-jetbrains-mono), monospace"
                letterSpacing="1.8"
              >
                {tab.coreTag}
              </text>
            </svg>
          </button>
        </div>

        {/* Right: Signature Crossed-X Wireframe Blueprint Box (from red-blue-dashboard-2.jpg) */}
        <div className="flex flex-col items-center gap-2">
          <div className="w-full font-mono text-[8px] tracking-[0.18em] text-[#4c6066]">
            PROCESSING BAY
          </div>
          <div className="relative h-28 w-full border border-[#3cc9e8]/22 bg-[#040708]/70">
            <svg viewBox="0 0 120 110" className="h-full w-full">
              <line x1="0" y1="0" x2="120" y2="110" stroke="rgba(60,201,232,0.16)" strokeWidth="0.9" />
              <line x1="120" y1="0" x2="0" y2="110" stroke="rgba(237,103,72,0.14)" strokeWidth="0.9" />
              <rect x="44" y="40" width="32" height="30" fill="none" stroke="rgba(238,245,246,0.22)" strokeWidth="0.8" />
              <circle cx="60" cy="55" r="2.2" fill="#3cc9e8" />
            </svg>
            <span className="absolute bottom-1.5 right-2 font-mono text-[7px] tracking-[0.16em] text-[#556b72]">
              AUX // IDLE
            </span>
          </div>
        </div>
      </div>

      {/* Lower Airy Row: Harmonic Wave Bridges + 4 Hairline Segmented Rings */}
      <div className="space-y-4">
        {/* Dual Wave Bridges */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {treads.map((tread) => (
            <div key={tread.id} className="border-t border-[#3cc9e8]/15 pt-3">
              <div className="mb-2 flex items-center justify-between font-mono text-[9px] tracking-[0.16em]">
                <span className="text-[#566b72]">TREAD // {tread.frameId}</span>
                <span className="chroma-red">{tread.labelCode}</span>
              </div>

              <div className="grid grid-cols-[34px_minmax(0,1fr)_34px] items-center gap-2">
                <div className="flex flex-col gap-2">
                  <div className="fui-port-tile-active flex h-8 w-8 items-center justify-center font-mono text-[10px] font-semibold text-[#ddf4f9]">
                    {tread.leftTop}
                  </div>
                  <div className="fui-port-tile flex h-8 w-8 items-center justify-center font-mono text-[10px] font-semibold text-[#b8d4d8]">
                    {tread.leftBottom}
                  </div>
                </div>

                <svg viewBox="0 0 110 72" className="h-[72px] w-full">
                  <path
                    d={`M 0 16 Q ${26 + waveShift} 4, 55 16 T 110 16`}
                    fill="none"
                    stroke="#ed6748"
                    strokeWidth="1.2"
                  />
                  <path
                    d={`M 0 22 Q ${26 + waveShift} 32, 55 22 T 110 22`}
                    fill="none"
                    stroke="#3cc9e8"
                    strokeWidth="0.9"
                    opacity="0.6"
                  />
                  <path
                    d={`M 0 50 Q ${30 - waveShift} 38, 55 50 T 110 50`}
                    fill="none"
                    stroke="#ed6748"
                    strokeWidth="1.2"
                  />
                  <path
                    d={`M 0 56 Q ${30 - waveShift} 66, 55 56 T 110 56`}
                    fill="none"
                    stroke="#3cc9e8"
                    strokeWidth="0.9"
                    opacity="0.6"
                  />
                </svg>

                <div className="flex flex-col gap-2">
                  <div className="fui-port-tile flex h-8 w-8 items-center justify-center font-mono text-[10px] font-semibold text-[#b8d4d8]">
                    {tread.rightTop}
                  </div>
                  <div className="fui-port-tile-active flex h-8 w-8 items-center justify-center font-mono text-[10px] font-semibold text-[#ddf4f9]">
                    {tread.rightBottom}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* 4 Hairline Segmented Ring Gauges */}
        <div className="border-t border-[#3cc9e8]/15 pt-3">
          <div className="mb-2 flex items-center justify-between font-mono text-[8px] tracking-[0.2em] text-[#52646b]">
            <span>STREAM FLOAT GENE // SPIN 2232</span>
            <span className="text-[#3cc9e8]/80">4 CHANNELS LOCKED</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {tab.ringValues.map((val, i) => (
              <HairlineRing
                key={i}
                value={Math.min(98, Math.max(20, val + Math.round(Math.sin(tick + i) * 3)))}
                label={`S-0${i + 1}`}
                tag={`F-1${i}`}
              />
            ))}
          </div>
        </div>

        {/* Bottom Hollow-Circle Node Track Rail */}
        <div className="flex items-center gap-2 pt-1">
          <span className="h-2.5 w-2.5 rounded-full border border-[#ddf4f9]/65" />
          <span className="h-px flex-1 bg-[#3cc9e8]/22" />
          <span className="h-2.5 w-2.5 rounded-full border border-[#3cc9e8]" />
          <span className="h-px w-20 bg-[#ed6748]/30" />
          <span className="h-2.5 w-2.5 rounded-full border border-[#ed6748]/75" />
        </div>
      </div>
    </main>
  );
}
