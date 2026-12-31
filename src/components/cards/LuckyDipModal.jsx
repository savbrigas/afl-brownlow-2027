import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  RARITY_META,
  pickLuckyDipChoice,
} from "../../lib/cardsService";
import {
  playErrorBuzz,
  playLuckyDipDeal,
  playLuckyDipPick,
} from "../../lib/cardsSoundEngine";
import { fireConfetti } from "../../lib/confetti";
import { hapticTap } from "../../lib/haptics";
import { PlayerCardTile } from "./PlayerCardTile";
import "./cards.css";

export function LuckyDipModal({
  playerId,
  pendingLuckyDip,
  onPicked,
  onClose,
  onToast,
}) {
  const [pickingId, setPickingId] = useState("");
  const [claimedCard, setClaimedCard] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    playLuckyDipDeal();
  }, []);

  const candidates = Array.isArray(pendingLuckyDip?.candidates)
    ? pendingLuckyDip.candidates
    : [];
  const tierMeta =
    RARITY_META[pendingLuckyDip?.rarity] || RARITY_META.rare;

  const handlePick = async (card) => {
    if (pickingId || claimedCard) return;
    setPickingId(card.id);
    setError("");
    hapticTap(12);
    try {
      const res = await pickLuckyDipChoice(playerId, card.id);
      playLuckyDipPick();
      if (
        res.pickedCard?.rarity === "legendary" ||
        res.pickedCard?.rarity === "epic"
      ) {
        fireConfetti();
      }
      setClaimedCard(res.pickedCard);
      onToast?.(
        res.pickedCard?.isNew
          ? `🎲 Added ${res.pickedCard.name} to your 2027 Binder!`
          : `🎲 ${res.pickedCard.name} (+${res.pickedCard.autoScrappedTokens || 0} 🪙 duplicate bonus)!`,
        "ok"
      );
      onPicked?.(res);
    } catch (err) {
      playErrorBuzz();
      setError(err?.message || "Could not claim player. Please try again.");
    } finally {
      setPickingId("");
    }
  };

  return createPortal(
    <div
      className="bd bd-mob-sheet"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pickingId) onClose?.();
      }}
    >
      <div
        className="mod mod-mob-sheet cards-modal-wide lucky-dip-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Lucky Dip 1-of-3 Choice Pack"
      >
        <div className="cards-modal-head">
          <div>
            <div className="arc-kicker">
              LUCKY DIP CHOICE PACK · {tierMeta.label.toUpperCase()} TIER
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 19, fontWeight: 900 }}>
              {claimedCard
                ? `🎉 ${claimedCard.name} Added to Your Binder!`
                : "🎲 Pick 1 of 3 Players"}
            </h2>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onClose}
            disabled={Boolean(pickingId)}
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        <div className="cards-modal-body">
          {error && (
            <div className="err" style={{ marginBottom: 12 }}>
              {error}
            </div>
          )}

          {claimedCard ? (
            <div className="lucky-dip-claimed">
              <div style={{ width: 210, margin: "0 auto" }}>
                <PlayerCardTile
                  card={claimedCard}
                  owned
                  variant={claimedCard.variant || "base"}
                  totalPulled={claimedCard.totalPulled || 1}
                  revealAnim="is-flip-burst"
                  revealMeta={{
                    isNew: claimedCard.isNew,
                    isDuplicate: claimedCard.isDuplicate,
                    autoScrappedTokens: claimedCard.autoScrappedTokens,
                    upgradedVariant: claimedCard.upgradedVariant,
                  }}
                />
              </div>
              <button
                type="button"
                className="btn btn-p"
                style={{ marginTop: 16 }}
                onClick={onClose}
              >
                Awesome! Back to My Collection
              </button>
            </div>
          ) : (
            <>
              <p className="sub" style={{ fontSize: 13, margin: "0 0 14px" }}>
                Choose the <strong>1 player</strong> you want most for your 18-Club Binder.
                Unowned players are prioritised!
              </p>

              <div className="lucky-dip-grid">
                {candidates.map((card, idx) => {
                  const isBusy = pickingId === card.id;
                  return (
                    <div
                      key={card.id}
                      className="lucky-dip-option"
                      style={{ "--deal-i": idx }}
                    >
                      <div className="lucky-dip-badge-row">
                        {card.alreadyOwned ? (
                          <span className="lucky-dip-tag is-owned">Already Owned</span>
                        ) : (
                          <span className="lucky-dip-tag is-new">NEW FOR BINDER</span>
                        )}
                      </div>
                      <PlayerCardTile
                        card={card}
                        owned
                        variant="base"
                        totalPulled={1}
                        onInspectClick={() => handlePick(card)}
                      />
                      <button
                        type="button"
                        className="btn btn-p btn-sm"
                        style={{ width: "100%", marginTop: 8 }}
                        disabled={Boolean(pickingId)}
                        onClick={() => handlePick(card)}
                      >
                        {isBusy ? "Claiming…" : `✨ Pick ${card.name.split(" ").slice(-1)[0]}`}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
