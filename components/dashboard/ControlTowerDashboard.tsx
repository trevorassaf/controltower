"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { SessionUser } from "@/lib/auth";
import { DiagnosticsColumn } from "./DiagnosticsColumn";
import { GroceryLauncherCard } from "./GroceryLauncherCard";
import { LiveFeedsColumn } from "./LiveFeedsColumn";
import { SchematicCoreColumn } from "./SchematicCoreColumn";
import { TopCommandBar } from "./TopCommandBar";
import { VocabLauncherCard } from "./VocabLauncherCard";
import {
  COMMAND_TABS,
  INITIAL_FEEDS,
  TACTICAL_UNITS,
  TREAD_FEEDS,
  type CommandTabId,
  type LiveFeedChannel,
} from "./types";

interface ControlTowerDashboardProps {
  user: SessionUser;
}

export function ControlTowerDashboard({ user }: ControlTowerDashboardProps) {
  const router = useRouter();
  const [activeTabId, setActiveTabId] = useState<CommandTabId>("data-flow");
  const [feeds, setFeeds] = useState<LiveFeedChannel[]>(INITIAL_FEEDS);
  const [selectedUnitId, setSelectedUnitId] = useState<string>(TACTICAL_UNITS[2].id);
  const [dialIndex, setDialIndex] = useState<number>(2); // starts on "A3"
  const [coreBoost, setCoreBoost] = useState<number>(0);
  const [meterOverride, setMeterOverride] = useState<{ left?: number; right?: number }>({});
  const [isLive, setIsLive] = useState<boolean>(true);
  const [isSigningOut, setIsSigningOut] = useState<boolean>(false);
  const [tick, setTick] = useState<number>(0);
  const [utcTime, setUtcTime] = useState<string>("--:--:-- UTC");

  const activeTab =
    COMMAND_TABS.find((t) => t.id === activeTabId) ?? COMMAND_TABS[0];
  const selectedUnit =
    TACTICAL_UNITS.find((u) => u.id === selectedUnitId) ?? TACTICAL_UNITS[0];

  useEffect(() => {
    const updateClock = () => {
      setUtcTime(`${new Date().toISOString().slice(11, 19)} UTC`);
    };
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isLive) return;
    const timer = setInterval(() => {
      setTick((prev) => (prev + 1) % 1000);
    }, 1800);
    return () => clearInterval(timer);
  }, [isLive]);

  const handleSelectTab = (id: CommandTabId) => {
    setActiveTabId(id);
    setMeterOverride({});
    setCoreBoost(0);
  };

  const handleToggleFeed = (id: string) => {
    setFeeds((prev) =>
      prev.map((f) =>
        f.id === id
          ? {
              ...f,
              active: !f.active,
              bpm: !f.active ? (f.bpm || 112) : 0,
              pressure: !f.active ? (f.pressure === "0/0" ? "126/82" : f.pressure) : "0/0",
              freqLabel: !f.active ? "SYNC FEED // ACTIVE" : "STANDBY FEED // IDLE",
            }
          : f
      )
    );
  };

  const meterLeft = meterOverride.left ?? activeTab.meterLeft;
  const meterRight = meterOverride.right ?? activeTab.meterRight;

  const handleAdjustMeter = (side: "left" | "right") => {
    setMeterOverride((prev) => {
      const current = side === "left" ? (prev.left ?? activeTab.meterLeft) : (prev.right ?? activeTab.meterRight);
      const next = current >= 6 ? 1 : current + 1;
      return { ...prev, [side]: next };
    });
  };

  const handlePulseCore = () => {
    setCoreBoost((prev) => (prev >= 12 ? 0 : prev + 3));
    setTick((prev) => prev + 1);
  };

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.replace("/login");
      router.refresh();
    }
  };

  return (
    <div className="fui-chroma-grid relative min-h-screen w-full p-3 sm:p-4 lg:p-5">
      {/* Atmospheric vignette, micro-scanlines, and subtle optical film grain */}
      <div className="fui-grunge-overlay" aria-hidden="true" />
      <div className="fui-grain-layer" aria-hidden="true" />

      <div className="relative z-10 mx-auto flex w-full max-w-[1620px] flex-col">
        {/* Top Minimalist Command Bar */}
        <TopCommandBar
          tabs={COMMAND_TABS}
          activeTab={activeTabId}
          onSelectTab={handleSelectTab}
          screenVersion={activeTab.screenVersion}
          utcTime={utcTime}
          isLive={isLive}
          onToggleLive={() => setIsLive((prev) => !prev)}
          user={user}
          isSigningOut={isSigningOut}
          onSignOut={handleSignOut}
        />

        {/* Daily Vocabulary & Grocery Ops Launcher Strips */}
        <VocabLauncherCard />
        <GroceryLauncherCard />

        {/* Main 3-Column Dark Optical FUI Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)_295px] xl:grid-cols-[345px_minmax(0,1fr)_315px]">
          <LiveFeedsColumn
            feeds={feeds}
            onToggleFeed={handleToggleFeed}
            units={TACTICAL_UNITS}
            selectedUnitId={selectedUnitId}
            onSelectUnit={setSelectedUnitId}
            tick={tick}
          />

          <SchematicCoreColumn
            tab={activeTab}
            treads={TREAD_FEEDS}
            selectedUnitTitle={selectedUnit.title}
            coreBoost={coreBoost}
            onPulseCore={handlePulseCore}
            tick={tick}
          />

          <DiagnosticsColumn
            tab={activeTab}
            dialIndex={dialIndex}
            onStepDial={(delta) => setDialIndex((prev) => prev + delta)}
            meterLeft={meterLeft}
            meterRight={meterRight}
            onAdjustMeter={handleAdjustMeter}
            tick={tick}
          />
        </div>
      </div>
    </div>
  );
}
