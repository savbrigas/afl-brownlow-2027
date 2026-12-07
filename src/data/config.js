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
      name: "AFL Heritage Navy",
      brand: "#0f2544",
      acc: "#c89b3c",
      bgL: "#f3f5f8",
      bgD: "#0b1120",
      rad: 12,
    },
    {
      id: "mcg",
      name: "MCG Emerald & Gold",
      brand: "#064e3b",
      acc: "#d97706",
      bgL: "#f2f7f5",
      bgD: "#071512",
      rad: 12,
    },
    {
      id: "crimson",
      name: "Grand Final Crimson",
      brand: "#7f1d1d",
      acc: "#eab308",
      bgL: "#f8f4f4",
      bgD: "#160c0e",
      rad: 10,
    },
    {
      id: "slate",
      name: "Modern Ocean Slate",
      brand: "#1d4ed8",
      acc: "#0ea5e9",
      bgL: "#f1f5f9",
      bgD: "#090f1d",
      rad: 14,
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

export const DEFAULT_THEME = { ...CONFIG.PRESETS[0] };

export function clubName(code) {
  return (CONFIG.CLUBS[code] || [code])[0];
}

export function clubColor(code) {
  return (CONFIG.CLUBS[code] || ["", "#475569"])[1];
}
