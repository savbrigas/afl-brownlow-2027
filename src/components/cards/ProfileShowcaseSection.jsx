import { useMemo, useState } from "react";
import roster2027 from "../../data/afl_roster_2027.json";
import { getCollectionFlair } from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import { ShowcasePickerModal } from "./ShowcasePickerModal";
import "./cards.css";

/**
 * Phase 3 — Profile Showcase & Collection Badges section rendered inside ArcadePlayerCardModal.
 * Strictly feature-gated (only rendered when cardsEnabled && summary is available).
 */
export function ProfileShowcaseSection({
  playerId,
  summary,
  canEdit = false,
  onOpenBinder,
  onShowcaseSaved,
}) {
  const [pickerOpen, setPickerOpen] = useState(false);

  const rosterById = useMemo(() => {
    const map = {};
    for (const p of roster2027.players || []) map[p.id] = p;
    return map;
  }, []);

  if (!summary) return null;

  const flair = getCollectionFlair(summary);
  const pinnedIds = Array.isArray(summary.pinnedShowcase)
    ? summary.pinnedShowcase.slice(0, 3)
    : [];
  const collection = summary.collection || {};
  const pinnedCards = pinnedIds
    .map((id) => ({
      card: rosterById[id],
      entry: collection[id],
    }))
    .filter((item) => item.card && item.entry && item.entry.totalPulled >= 1);

  return (
    <div className="showcase-section" aria-label="2027 AFL Card Showcase">
      <div className="showcase-head">
        <div className="showcase-badges-row">
          <strong style={{ fontSize: 12.5 }}>🃏 2027 Card Showcase</strong>
          {flair?.isFoundingCollector && (
            <span
              className="founding-pill"
              title="Founding Collector — played Footy Daily Arcade before 2027 Cards launch"
            >
              🏅 Founding Collector
            </span>
          )}
          {flair && (
            <button
              type="button"
              className="album-progress-pill"
              onClick={() => {
                hapticTap(6);
                onOpenBinder?.();
              }}
              title="Open 2027 18-Club Card Binder"
            >
              <span>
                📖 {flair.ownedUnique}/{flair.totalRoster} ({flair.completionPct}%)
              </span>
              <span>·</span>
              <span>{flair.completedClubs}/18 Clubs</span>
            </button>
          )}
        </div>

        {canEdit && (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              hapticTap(6);
              setPickerOpen(true);
            }}
          >
            ⭐ {pinnedCards.length > 0 ? "Edit Showcase" : "Pin Cards"}
          </button>
        )}
      </div>

      {pinnedCards.length === 0 ? (
        <div className="showcase-empty-slot">
          <span style={{ fontSize: 20 }} aria-hidden="true">
            🃏
          </span>
          <span>Pin up to 3 favourite cards from your Binder</span>
          {canEdit && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ marginTop: 4 }}
              onClick={() => {
                hapticTap(6);
                setPickerOpen(true);
              }}
            >
              ⭐ Choose Showcase Cards
            </button>
          )}
        </div>
      ) : (
        <div className="showcase-3grid">
          {pinnedCards.map(({ card, entry }) => (
            <PlayerCardTile
              key={card.id}
              card={card}
              owned
              variant={entry.variant || "base"}
              totalPulled={entry.totalPulled || 1}
              spareCount={entry.spareCount || 0}
            />
          ))}
        </div>
      )}

      {pickerOpen && (
        <ShowcasePickerModal
          playerId={playerId}
          summary={summary}
          onSaved={onShowcaseSaved}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </div>
  );
}
