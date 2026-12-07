export function MovementBadge({ movement, showNewTop10 = false, compact = false }) {
  if (!movement) return null;

  const { delta, isNewTop10, prevRank } = movement;

  if (showNewTop10 && isNewTop10) {
    return (
      <span className="mv-wrap">
        <span
          className="mv-badge mv-new"
          title={
            prevRank
              ? `Entered Top 10 from #${prevRank}`
              : "New entrant in Overall Consensus Top 10"
          }
        >
          <span className="mv-star" aria-hidden="true">
            &#9733;
          </span>
          NEW
        </span>
        {!compact && delta > 0 && prevRank && (
          <span
            className="mv-badge mv-up"
            title={`Up ${delta} place${delta === 1 ? "" : "s"} from #${prevRank}`}
          >
            &#9650;{delta}
          </span>
        )}
      </span>
    );
  }

  if (delta > 0) {
    return (
      <span
        className="mv-badge mv-up"
        title={
          prevRank
            ? `Up ${delta} place${delta === 1 ? "" : "s"} from #${prevRank}`
            : `Up ${delta}`
        }
      >
        &#9650;{delta}
      </span>
    );
  }

  if (delta < 0) {
    const abs = Math.abs(delta);
    return (
      <span
        className="mv-badge mv-down"
        title={
          prevRank
            ? `Down ${abs} place${abs === 1 ? "" : "s"} from #${prevRank}`
            : `Down ${abs}`
        }
      >
        &#9660;{abs}
      </span>
    );
  }

  if (prevRank) {
    return (
      <span className="mv-badge mv-flat" title="No change since previous round">
        &ndash;
      </span>
    );
  }

  return null;
}
