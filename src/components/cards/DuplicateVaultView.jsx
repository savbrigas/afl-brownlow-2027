import { useMemo, useState } from "react";
import {
  RARITY_META,
  RARITY_ORDER,
  SCRAP_TOKEN_VALUES,
  getClubSwatch,
  scrapDuplicates,
} from "../../lib/cardsService";
import { hapticTap } from "../../lib/haptics";

const VARIANT_SHORT = {
  base: "Base",
  silver_foil: "✨ Silver Foil",
  gold_holo: "🌟 Gold Holo",
};

/**
 * Phase 2 — Duplicate Vault UI (POST /api/cards/scrap).
 * Supports "Scrap All Spares", per-rarity scrapping, and the Auto-Scrap toggle.
 */
export function DuplicateVaultView({
  playerId,
  summary,
  rosterPlayers = [],
  onUpdated,
  onToast,
}) {
  const [busyKey, setBusyKey] = useState("");
  const [rarityFilter, setRarityFilter] = useState("all");
  const [error, setError] = useState("");

  const rosterById = useMemo(() => {
    const map = {};
    for (const p of rosterPlayers) map[p.id] = p;
    return map;
  }, [rosterPlayers]);

  const spareItems = useMemo(() => {
    const col = summary?.collection || {};
    const list = [];
    for (const [cardId, entry] of Object.entries(col)) {
      const spares = Math.max(0, Number(entry?.spareCount) || 0);
      if (spares <= 0) continue;
      const card = rosterById[cardId];
      if (!card) continue;
      const unitValue = SCRAP_TOKEN_VALUES[card.rarity] || 5;
      list.push({
        card,
        spares,
        totalPulled: entry.totalPulled || 1,
        variant: entry.variant || "base",
        unitValue,
        totalValue: spares * unitValue,
      });
    }
    return list.sort((a, b) => {
      const rDiff =
        RARITY_ORDER.indexOf(b.card.rarity) - RARITY_ORDER.indexOf(a.card.rarity);
      if (rDiff !== 0) return rDiff;
      return b.totalValue - a.totalValue || a.card.name.localeCompare(b.card.name);
    });
  }, [summary, rosterById]);

  const rarityTotals = useMemo(() => {
    const out = {};
    for (const r of RARITY_ORDER) out[r] = { spares: 0, tokens: 0 };
    for (const item of spareItems) {
      if (out[item.card.rarity]) {
        out[item.card.rarity].spares += item.spares;
        out[item.card.rarity].tokens += item.totalValue;
      }
    }
    return out;
  }, [spareItems]);

  const totalSpares = useMemo(
    () => spareItems.reduce((acc, it) => acc + it.spares, 0),
    [spareItems]
  );
  const totalTokensPreview = useMemo(
    () => spareItems.reduce((acc, it) => acc + it.totalValue, 0),
    [spareItems]
  );

  const visibleItems = useMemo(() => {
    if (rarityFilter === "all") return spareItems;
    return spareItems.filter((it) => it.card.rarity === rarityFilter);
  }, [spareItems, rarityFilter]);

  const autoScrap = Boolean(summary?.autoScrapDuplicates);

  const runScrap = async (key, payload, successMsgBuilder) => {
    if (busyKey) return;
    setBusyKey(key);
    setError("");
    hapticTap(8);
    try {
      const res = await scrapDuplicates(playerId, payload);
      await onUpdated?.(res);
      if (successMsgBuilder) {
        onToast?.(successMsgBuilder(res));
      }
    } catch (err) {
      setError(err?.message || "Failed to update Duplicate Vault.");
    } finally {
      setBusyKey("");
    }
  };

  return (
    <div>
      {/* Auto-Scrap Toggle Card */}
      <div className="vault-toggle-card">
        <div style={{ flex: 1, minWidth: 220 }}>
          <strong style={{ fontSize: 13.5 }}>
            ⚡ Auto-Scrap Future Duplicates
          </strong>
          <div className="sub" style={{ fontSize: 12, marginTop: 2 }}>
            Automatically convert future duplicate pulls straight into Draft
            Tokens ({SCRAP_TOKEN_VALUES.common}/{SCRAP_TOKEN_VALUES.uncommon}/
            {SCRAP_TOKEN_VALUES.rare}/{SCRAP_TOKEN_VALUES.epic}/
            {SCRAP_TOKEN_VALUES.legendary}🪙). Scrapping spares{" "}
            <strong>never</strong> reduces <code>totalPulled</code> or
            downgrades Silver Foil / Gold Holo variants.
          </div>
        </div>
        <button
          type="button"
          className={`btn btn-sm ${autoScrap ? "btn-p" : ""}`}
          disabled={Boolean(busyKey)}
          aria-pressed={autoScrap}
          onClick={() =>
            runScrap(
              "toggle",
              { mode: "toggle_auto_scrap", autoScrapDuplicates: !autoScrap },
              (res) =>
                res.autoScrapDuplicates
                  ? "⚡ Auto-Scrap enabled for future duplicates"
                  : "Auto-Scrap turned off (spares will collect in Vault)"
            )
          }
        >
          {busyKey === "toggle"
            ? "Saving..."
            : autoScrap
              ? "ON ✓"
              : "OFF"}
        </button>
      </div>

      {error && (
        <div className="err" style={{ marginBottom: 12 }}>
          {error}
        </div>
      )}

      {/* Scrap All & By-Rarity Action Bar */}
      <div className="vault-actions-bar">
        <button
          type="button"
          className="btn btn-p btn-sm"
          disabled={totalSpares === 0 || Boolean(busyKey)}
          onClick={() =>
            runScrap("all", { mode: "all" }, (res) =>
              res.tokensEarned > 0
                ? `♻️ Scrapped ${res.scrappedSpares} spares for +${res.tokensEarned} Draft Tokens!`
                : "Duplicate Vault is already empty."
            )
          }
        >
          {busyKey === "all"
            ? "Scrapping..."
            : totalSpares > 0
              ? `♻️ Scrap All Spares (+${totalTokensPreview}🪙)`
              : "♻️ Scrap All Spares (0)"}
        </button>

        {RARITY_ORDER.map((r) => {
          const rMeta = RARITY_META[r];
          const tot = rarityTotals[r];
          if (tot.spares <= 0) return null;
          return (
            <button
              key={`scrap-${r}`}
              type="button"
              className="btn btn-sm"
              disabled={Boolean(busyKey)}
              style={{ borderColor: rMeta.color }}
              onClick={() =>
                runScrap(
                  `rarity_${r}`,
                  { mode: "by_rarity", rarity: r },
                  (res) =>
                    `♻️ Scrapped ${res.scrappedSpares} ${rMeta.label} spares (+${res.tokensEarned}🪙)`
                )
              }
            >
              {busyKey === `rarity_${r}`
                ? "..."
                : `Scrap ${rMeta.label} (${tot.spares} · +${tot.tokens}🪙)`}
            </button>
          );
        })}
      </div>

      {/* Filter Pills */}
      {spareItems.length > 0 && (
        <div className="cards-stats-strip">
          <button
            type="button"
            className="cards-stat-chip"
            style={{
              cursor: "pointer",
              borderColor: rarityFilter === "all" ? "var(--acc, #2563eb)" : undefined,
            }}
            onClick={() => setRarityFilter("all")}
          >
            All Spares: <strong>{totalSpares}</strong>
          </button>
          {[...RARITY_ORDER].reverse().map((r) => {
            const tot = rarityTotals[r];
            if (tot.spares <= 0) return null;
            const rMeta = RARITY_META[r];
            return (
              <button
                key={`flt-${r}`}
                type="button"
                className="cards-stat-chip"
                style={{
                  cursor: "pointer",
                  borderColor: rarityFilter === r ? rMeta.color : undefined,
                }}
                onClick={() =>
                  setRarityFilter((prev) => (prev === r ? "all" : r))
                }
              >
                <span
                  className="binder-club-dot"
                  style={{ background: rMeta.color }}
                />
                {rMeta.label}: <strong>{tot.spares}</strong>
              </button>
            );
          })}
        </div>
      )}

      {/* Spare List or Clean Empty State */}
      {visibleItems.length === 0 ? (
        <div style={{ textAlign: "center", padding: "32px 12px" }}>
          <div style={{ fontSize: 34, marginBottom: 8 }}>♻️</div>
          <h3 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 900 }}>
            Duplicate Vault is Empty
          </h3>
          <p className="sub" style={{ maxWidth: 420, margin: "0 auto", fontSize: 12.5 }}>
            {autoScrap
              ? "Auto-Scrap is ON — any duplicate cards you pull are converted straight into Draft Tokens automatically."
              : "Pull duplicate players in packs and their spares will appear here ready to scrap into Draft Tokens (5 / 15 / 40 / 120 / 300🪙)."}
          </p>
        </div>
      ) : (
        <div className="vault-list">
          {visibleItems.map((item) => {
            const sw = getClubSwatch(item.card.club);
            const rMeta = RARITY_META[item.card.rarity] || RARITY_META.common;
            return (
              <div key={item.card.id} className="vault-row">
                <div className="vault-row-left">
                  <span
                    className="vault-swatch"
                    style={{ background: sw.primary }}
                    aria-hidden="true"
                  />
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 13.5,
                        fontWeight: 900,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {item.card.name}{" "}
                      <span className="sub" style={{ fontWeight: 700, fontSize: 11.5 }}>
                        ({item.card.club} · {item.card.ovr} OVR)
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        alignItems: "center",
                        gap: 6,
                        marginTop: 3,
                        fontSize: 11,
                      }}
                    >
                      <span
                        className="pcard-rarity-pill"
                        style={{ background: rMeta.color }}
                      >
                        {rMeta.label}
                      </span>
                      <span className="sub">
                        {VARIANT_SHORT[item.variant] || "Base"} · ×{item.totalPulled} pulled
                      </span>
                    </div>
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 900 }}>
                    +{item.totalValue}🪙
                  </div>
                  <div className="sub" style={{ fontSize: 11 }}>
                    {item.spares} spare{item.spares === 1 ? "" : "s"} × {item.unitValue}🪙
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
