import { useId } from "react";
import { clubColor, clubName } from "../data/config";

export const JUMPER_PATH =
  "M6 2.5 L9.2 2.5 Q12 6.2 14.8 2.5 L18 2.5 L21.5 6.8 L18.8 9.8 L18.8 21.5 L5.2 21.5 L5.2 9.8 L2.5 6.8 Z";

const CLUB_CODE_ALIASES = {
  BL: "BRL",
  PA: "PTA",
  WB: "WBD",
};

export function normalizeClubCode(code) {
  const up = String(code || "").trim().toUpperCase();
  return CLUB_CODE_ALIASES[up] || up;
}

export function GuernseyPattern({ code }) {
  switch (normalizeClubCode(code)) {
    case "ADE": // Navy with Red & Gold hoops
      return (
        <>
          <rect width="24" height="24" fill="#002B5C" />
          <rect y="9" width="24" height="3.2" fill="#E21937" />
          <rect y="12.2" width="24" height="2.8" fill="#FFD200" />
          <rect y="17.2" width="24" height="2.4" fill="#E21937" />
        </>
      );
    case "BRL": // Maroon with Blue yoke & Gold Lion band
      return (
        <>
          <rect width="24" height="24" fill="#7C003E" />
          <path d="M0 0 H24 V9.5 Q12 12.5 0 9.5 Z" fill="#0055A3" />
          <circle cx="12" cy="15.2" r="3" fill="#FDBE57" />
        </>
      );
    case "CAR": // Navy with crisp White monogram bar
      return (
        <>
          <rect width="24" height="24" fill="#031A29" />
          <circle cx="12" cy="12.5" r="4" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
          <path d="M10.5 11.2 L13.5 13.8 M13.5 11.2 L10.5 13.8" stroke="#FFFFFF" strokeWidth="1.2" />
        </>
      );
    case "COL": // Black & White vertical stripes
      return (
        <>
          <rect width="24" height="24" fill="#FFFFFF" />
          <rect x="4" width="3.2" height="24" fill="#111827" />
          <rect x="10.4" width="3.2" height="24" fill="#111827" />
          <rect x="16.8" width="3.2" height="24" fill="#111827" />
        </>
      );
    case "ESS": // Black with diagonal Red sash
      return (
        <>
          <rect width="24" height="24" fill="#111111" />
          <path d="M16 0 L22 0 L8 24 L2 24 Z" fill="#CC2031" />
        </>
      );
    case "FRE": // Purple with 3 White chevrons
      return (
        <>
          <rect width="24" height="24" fill="#2A1A54" />
          <path d="M3 8.5 L12 13 L21 8.5" fill="none" stroke="#FFFFFF" strokeWidth="1.9" />
          <path d="M3 12.2 L12 16.7 L21 12.2" fill="none" stroke="#FFFFFF" strokeWidth="1.9" />
          <path d="M3 15.9 L12 20.4 L21 15.9" fill="none" stroke="#FFFFFF" strokeWidth="1.9" />
        </>
      );
    case "GEE": // White with Navy hoops
      return (
        <>
          <rect width="24" height="24" fill="#FFFFFF" />
          <rect y="5" width="24" height="3" fill="#1C3C63" />
          <rect y="11" width="24" height="3" fill="#1C3C63" />
          <rect y="17" width="24" height="3" fill="#1C3C63" />
        </>
      );
    case "GCS": // Red with Gold chest crest & blue trim
      return (
        <>
          <rect width="24" height="24" fill="#D93E39" />
          <rect y="18.5" width="24" height="3.5" fill="#007AC2" />
          <circle cx="12" cy="12" r="3.4" fill="#FBE122" />
        </>
      );
    case "GWS": // Charcoal with bold Orange yoke & G mark
      return (
        <>
          <rect width="24" height="24" fill="#2B2E34" />
          <path d="M0 0 H24 V11.5 L12 15 L0 11.5 Z" fill="#F47920" />
          <circle cx="12" cy="12.5" r="2.6" fill="#FFFFFF" />
        </>
      );
    case "HAW": // Gold & Brown vertical stripes
      return (
        <>
          <rect width="24" height="24" fill="#FBBF15" />
          <rect x="4" width="3.3" height="24" fill="#4D2004" />
          <rect x="10.4" width="3.3" height="24" fill="#4D2004" />
          <rect x="16.8" width="3.3" height="24" fill="#4D2004" />
        </>
      );
    case "MEL": // Navy with Red V-yoke
      return (
        <>
          <rect width="24" height="24" fill="#0F1131" />
          <path d="M0 0 H24 V6.5 L12 14.5 L0 6.5 Z" fill="#CC2031" />
        </>
      );
    case "NTH": // Royal Blue & White vertical stripes
      return (
        <>
          <rect width="24" height="24" fill="#FFFFFF" />
          <rect x="4" width="3.3" height="24" fill="#013B9F" />
          <rect x="10.4" width="3.3" height="24" fill="#013B9F" />
          <rect x="16.8" width="3.3" height="24" fill="#013B9F" />
        </>
      );
    case "PTA": // Black with White & Teal V-chevrons
      return (
        <>
          <rect width="24" height="24" fill="#111111" />
          <path d="M2 7 L12 14.5 L22 7" fill="none" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M2 11.2 L12 18.7 L22 11.2" fill="none" stroke="#008AAB" strokeWidth="2.4" />
        </>
      );
    case "RIC": // Black with Yellow diagonal sash
      return (
        <>
          <rect width="24" height="24" fill="#18181B" />
          <path d="M16 0 L22 0 L8 24 L2 24 Z" fill="#FFD200" />
        </>
      );
    case "STK": // Red, White, Black vertical tri-panels
      return (
        <>
          <rect x="0" width="9.5" height="24" fill="#ED0F05" />
          <rect x="9.5" width="5" height="24" fill="#FFFFFF" />
          <rect x="14.5" width="9.5" height="24" fill="#111827" />
        </>
      );
    case "SYD": // Red with White top V-yoke
      return (
        <>
          <rect width="24" height="24" fill="#E1251B" />
          <path d="M0 0 H24 V6.5 L12 14 L0 6.5 Z" fill="#FFFFFF" />
        </>
      );
    case "WCE": // Royal Blue with Gold wings
      return (
        <>
          <rect width="24" height="24" fill="#003087" />
          <path d="M2 10 Q12 17 22 10 L22 14.2 Q12 20.5 2 14.2 Z" fill="#F2A900" />
        </>
      );
    case "WBD": // Royal Blue with Red & White horizontal hoops
      return (
        <>
          <rect width="24" height="24" fill="#014896" />
          <rect y="9.5" width="24" height="2.7" fill="#CC2031" />
          <rect y="12.2" width="24" height="2.7" fill="#FFFFFF" />
        </>
      );
    default:
      return <rect width="24" height="24" fill={clubColor(code)} />;
  }
}

export function GuernseyIcon({ code, size = 15 }) {
  const clipId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="guernsey-svg"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={JUMPER_PATH} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <GuernseyPattern code={code} />
      </g>
      <path
        d={JUMPER_PATH}
        fill="none"
        stroke="rgba(255,255,255,0.45)"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ClubBadge({ code, size = "sm", showCode = true }) {
  if (!code) return null;
  if (!showCode) {
    return (
      <span
        className={`club-emblem club-emblem-${size}`}
        title={clubName(code)}
      >
        <GuernseyIcon code={code} size={size === "lg" ? 28 : 18} />
      </span>
    );
  }
  return (
    <span
      className={`club ${size === "lg" ? "club-lg" : ""}`}
      style={{ background: clubColor(code) }}
      title={clubName(code)}
    >
      <GuernseyIcon code={code} size={size === "lg" ? 18 : 13} />
      <span>{code}</span>
    </span>
  );
}
