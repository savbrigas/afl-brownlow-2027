import { clubColor } from "../data/config";

export function ClubBadge({ code }) {
  return (
    <span className="club" style={{ background: clubColor(code) }}>
      {code}
    </span>
  );
}
