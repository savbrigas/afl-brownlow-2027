import {
  calcStageDistribution,
  calcUmpireVoteConsensus,
} from "../../lib/arcadeCrowdStats";

export function StageDistributionCard({
  rows = [],
  maxStages = 6,
  mode = "tries",
  labelPrefix = "Guess",
  missLabel = "Missed",
  myStage = null,
  title = "Today's Guess Distribution",
}) {
  const { total, buckets, maxCount } = calcStageDistribution(rows, {
    maxStages,
    mode,
    labelPrefix,
    missLabel,
  });

  if (total === 0) return null;

  return (
    <div className="card arc-crowd-card">
      <div className="arc-crowd-head">
        <strong>📊 {title}</strong>
        <span className="sub">
          {total} player{total === 1 ? "" : "s"} today
        </span>
      </div>

      <div className="arc-dist-list">
        {buckets.map((b) => {
          const isMe = myStage !== null && String(myStage) === String(b.key);
          const barW =
            maxCount > 0 && b.count > 0
              ? Math.max(10, Math.round((b.count / maxCount) * 100))
              : 0;
          return (
            <div
              key={String(b.key)}
              className={`arc-dist-row ${isMe ? "is-me" : ""} ${
                b.key === "miss" ? "is-miss" : ""
              }`}
            >
              <span className="arc-dist-lbl">{b.label}</span>
              <div className="arc-dist-track">
                {b.count > 0 ? (
                  <div
                    className={`arc-dist-bar ${isMe ? "is-me" : ""} ${
                      b.key === "miss" ? "is-miss" : ""
                    }`}
                    style={{ width: `${barW}%` }}
                  >
                    <span>
                      {b.count}
                      {isMe ? " (You)" : ""}
                    </span>
                  </div>
                ) : (
                  <span className="arc-dist-zero">0</span>
                )}
              </div>
              <span className="arc-dist-pct">{b.pct}%</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function UmpiresConsensusCard({ rows = [], officialByPts = {}, myPicks = {} }) {
  const { sampleSize, slots } = calcUmpireVoteConsensus(rows);
  if (sampleSize === 0) return null;

  return (
    <div className="card arc-crowd-card">
      <div className="arc-crowd-head">
        <strong>📊 Crowd 3-2-1 Consensus</strong>
        <span className="sub">
          Based on {sampleSize} ballot{sampleSize === 1 ? "" : "s"} today
        </span>
      </div>

      <div className="arc-ue-cons-grid">
        {slots.map((sl) => {
          const officialName = officialByPts[sl.pts] || "";
          const myPick = myPicks[`v${sl.pts}`] || "";
          return (
            <div key={sl.pts} className="arc-ue-cons-col">
              <div className="arc-ue-cons-head">
                <span className={`rv-pts rv-${sl.pts}`}>{sl.pts}v</span>
                <strong>Most Picked for {sl.pts} Votes</strong>
              </div>
              {sl.top.length === 0 ? (
                <div className="sub" style={{ fontSize: 12 }}>
                  No picks yet
                </div>
              ) : (
                <div className="arc-ue-cons-list">
                  {sl.top.map((item, idx) => {
                    const isOfficial = item.name === officialName;
                    const isMine = item.name === myPick;
                    return (
                      <div key={item.name} className="arc-ue-cons-item">
                        <div className="arc-ue-cons-top">
                          <span className="arc-ue-cons-name">
                            {idx === 0 ? <strong>{item.name}</strong> : item.name}
                            {isOfficial && (
                              <span
                                className="arc-crowd-tag is-ok"
                                title="Official umpire pick"
                              >
                                Official
                              </span>
                            )}
                            {isMine && (
                              <span className="arc-crowd-tag is-you">You</span>
                            )}
                          </span>
                          <span className="arc-ue-cons-pct">{item.pct}%</span>
                        </div>
                        <div className="arc-ue-cons-bar-bg">
                          <div
                            className={`arc-ue-cons-bar-fill ${
                              isOfficial ? "is-ok" : ""
                            }`}
                            style={{ width: `${Math.max(4, item.pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
