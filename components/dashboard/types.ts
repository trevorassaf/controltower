export type CommandTabId =
  | "data-flow"
  | "node-matrix"
  | "link-spot"
  | "cloud-raid"
  | "link-gen"
  | "frame-core";

export interface CommandTab {
  id: CommandTabId;
  label: string;
  accent: "cyan" | "red" | "solid-red" | "solid-cyan";
  rxCode: string;
  coreValue: number;
  coreTag: string;
  screenVersion: string;
  meterLeft: number; // 0..6 segments
  meterRight: number; // 0..6 segments
  eqLevels: number[]; // 5 columns, 0..6 blocks
  ringValues: [number, number, number, number];
}

export interface LiveFeedChannel {
  id: string;
  num: string;
  code: string;
  operator: string;
  active: boolean;
  bpm: number;
  pressure: string;
  freqLabel: string;
}

export interface TacticalUnitRow {
  id: string;
  index: number;
  tag: string;
  title: string;
  subtitle: string;
  metrics: [string, string, string];
  charge: number;
}

export interface TreadPair {
  id: string;
  leftTop: string;
  leftBottom: string;
  rightTop: string;
  rightBottom: string;
  labelCode: string;
  frameId: string;
}

export const COMMAND_TABS: CommandTab[] = [
  {
    id: "data-flow",
    label: "DATA FLOW",
    accent: "cyan",
    rxCode: "RX 29",
    coreValue: 62,
    coreTag: "CT-8",
    screenVersion: "FD-X2.V3",
    meterLeft: 6,
    meterRight: 5,
    eqLevels: [3, 4, 1, 3, 5],
    ringValues: [74, 58, 82, 66],
  },
  {
    id: "node-matrix",
    label: "FGT / STT",
    accent: "cyan",
    rxCode: "RX 41",
    coreValue: 78,
    coreTag: "RD-9",
    screenVersion: "FD-X4.V1",
    meterLeft: 5,
    meterRight: 6,
    eqLevels: [4, 5, 3, 4, 6],
    ringValues: [88, 64, 71, 90],
  },
  {
    id: "link-spot",
    label: "LINK SPOT",
    accent: "red",
    rxCode: "RX 18",
    coreValue: 49,
    coreTag: "LS-4",
    screenVersion: "FD-L8.V2",
    meterLeft: 4,
    meterRight: 3,
    eqLevels: [5, 3, 2, 4, 3],
    ringValues: [52, 79, 44, 68],
  },
  {
    id: "cloud-raid",
    label: "CLOUD RAID",
    accent: "solid-red",
    rxCode: "RX 65",
    coreValue: 91,
    coreTag: "CR-2",
    screenVersion: "FD-C9.V4",
    meterLeft: 6,
    meterRight: 4,
    eqLevels: [6, 5, 2, 5, 4],
    ringValues: [93, 84, 69, 76],
  },
  {
    id: "link-gen",
    label: "LINK GEN.X",
    accent: "solid-red",
    rxCode: "RX 23",
    coreValue: 54,
    coreTag: "GX-7",
    screenVersion: "FD-G1.V3",
    meterLeft: 5,
    meterRight: 5,
    eqLevels: [2, 4, 5, 3, 6],
    ringValues: [61, 72, 85, 54],
  },
  {
    id: "frame-core",
    label: "FRAME CORE",
    accent: "solid-cyan",
    rxCode: "RX 88",
    coreValue: 84,
    coreTag: "FC-0",
    screenVersion: "FD-F0.V6",
    meterLeft: 4,
    meterRight: 6,
    eqLevels: [3, 6, 4, 2, 6],
    ringValues: [80, 91, 77, 89],
  },
];

export const INITIAL_FEEDS: LiveFeedChannel[] = [
  {
    id: "op-01",
    num: "01",
    code: "R45_HJ7 // O.T.301",
    operator: "GATEWAY-01",
    active: true,
    bpm: 138,
    pressure: "143/91",
    freqLabel: "INGRESS FREQ // 124 HZ",
  },
  {
    id: "op-02",
    num: "02",
    code: "SL9_PL5 // 7.J.009",
    operator: "WORKER-02",
    active: false,
    bpm: 0,
    pressure: "0/0",
    freqLabel: "STANDBY FEED // IDLE",
  },
  {
    id: "op-03",
    num: "03",
    code: "MMS_66R // 8.X.099",
    operator: "DOCKER-03",
    active: true,
    bpm: 96,
    pressure: "118/74",
    freqLabel: "MESH FREQ // 88 HZ",
  },
];

export const TACTICAL_UNITS: TacticalUnitRow[] = [
  {
    id: "xr-072",
    index: 3,
    tag: "GUARD NODE XT-001",
    title: "XR 072 [GCP]",
    subtitle: "US-WEST1-B // E2-SMALL",
    metrics: ["18%", "44%", "92%"],
    charge: 82,
  },
  {
    id: "xr-105",
    index: 8,
    tag: "GUARD ROVER XT-002",
    title: "XR 105",
    subtitle: "DOCKER ENGINE // PORT 80",
    metrics: ["20%", "52%", "76%"],
    charge: 64,
  },
  {
    id: "xr-233",
    index: 9,
    tag: "CORE RELAY XT-003",
    title: "XR 233 [INT]",
    subtitle: "CONTROLTOWER // STANDALONE",
    metrics: ["34%", "68%", "99%"],
    charge: 94,
  },
];

export const TREAD_FEEDS: TreadPair[] = [
  {
    id: "rx-23",
    leftTop: "SG",
    leftBottom: "SG",
    rightTop: "SG",
    rightBottom: "SG",
    labelCode: "RX 23",
    frameId: "ID 0.FD",
  },
  {
    id: "rx-65",
    leftTop: "SR",
    leftBottom: "SE",
    rightTop: "SE",
    rightBottom: "SR",
    labelCode: "RX 65",
    frameId: "ID 2.F7",
  },
];
