// Core configuration for the 2027 AFL Brownlow Predictor
// Edit seats, admins, weighting, presets, or club metadata here.

export const CONFIG = {
  LOCAL_STORAGE_KEY: "afl_brownlow_2027_v2",
  USERS: ["Gunners", "Rags", "Niko", "Jarrod"],
  ADMINS: ["Gunners"], // Primary admin(s) — always retain admin rights
  AFL: "AFL",
  AFL_WEIGHT: 0.1,
  PRESETS: [
    {
      id: "heritage",
      name: "Brownlow Gold",
      brand: "#0f2544",
      acc: "#c89b3c",
      bgL: "#f3f5f8",
      bgD: "#090f1d",
      rad: 12,
    },
    {
      id: "stadium",
      name: "Stadium Night",
      brand: "#1e293b",
      acc: "#f59e0b",
      bgL: "#f1f5f9",
      bgD: "#060b16",
      rad: 14,
    },
    {
      id: "sportsbet",
      name: "Sportsbet Royal",
      brand: "#0054a6",
      acc: "#facc15",
      bgL: "#f1f6fc",
      bgD: "#071326",
      rad: 12,
    },
    {
      id: "magpies",
      name: "Collingwood",
      brand: "#111827",
      acc: "#d4af37",
      bgL: "#f4f4f5",
      bgD: "#09090b",
      rad: 10,
    },
    {
      id: "blues",
      name: "Carlton Navy",
      brand: "#031A29",
      acc: "#38bdf8",
      bgL: "#f0f5f9",
      bgD: "#05101a",
      rad: 12,
    },
    {
      id: "bombers",
      name: "Essendon Red",
      brand: "#18181b",
      acc: "#dc2626",
      bgL: "#f8f4f4",
      bgD: "#12090a",
      rad: 10,
    },
    {
      id: "tigers",
      name: "Richmond Gold",
      brand: "#18181b",
      acc: "#eab308",
      bgL: "#f7f6f2",
      bgD: "#0d0c09",
      rad: 12,
    },
    {
      id: "swans",
      name: "Sydney Bloods",
      brand: "#991b1b",
      acc: "#facc15",
      bgL: "#faf3f3",
      bgD: "#17090b",
      rad: 12,
    },
    {
      id: "lions",
      name: "Brisbane Lions",
      brand: "#7C003E",
      acc: "#f59e0b",
      bgL: "#f9f3f6",
      bgD: "#150712",
      rad: 12,
    },
    {
      id: "mcg",
      name: "MCG Emerald",
      brand: "#064e3b",
      acc: "#d97706",
      bgL: "#f2f7f5",
      bgD: "#071512",
      rad: 12,
    },
  ],
  CLUBS: {
    ADE: ["Adelaide Crows", "#002B5C"],
    BRL: ["Brisbane Lions", "#7C003E"],
    CAR: ["Carlton", "#031A29"],
    COL: ["Collingwood", "#111827"],
    ESS: ["Essendon", "#CC2031"],
    FRE: ["Fremantle", "#2A1A54"],
    GEE: ["Geelong Cats", "#1C3C63"],
    GCS: ["Gold Coast Suns", "#D93E39"],
    GWS: ["GWS Giants", "#F47920"],
    HAW: ["Hawthorn", "#4D2004"],
    MEL: ["Melbourne", "#0F1131"],
    NTH: ["North Melbourne", "#013B9F"],
    PTA: ["Port Adelaide", "#008AAB"],
    RIC: ["Richmond", "#262626"],
    STK: ["St Kilda", "#ED0F05"],
    SYD: ["Sydney Swans", "#E1251B"],
    WCE: ["West Coast Eagles", "#003087"],
    WBD: ["Western Bulldogs", "#014896"],
  },
};

export const DEFAULT_THEME = {
  ...CONFIG.PRESETS[0],
  blindTipping: false,
  injuries: {},
};

export function clubName(code) {
  return (CONFIG.CLUBS[code] || [code])[0];
}

export function clubColor(code) {
  return (CONFIG.CLUBS[code] || ["", "#475569"])[1];
}
