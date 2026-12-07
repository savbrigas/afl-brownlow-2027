import { CONFIG, DEFAULT_THEME } from "../data/config";

export function AdminTab({
  isAdmin,
  theme,
  profiles,
  predictions,
  isCloudMode,
  onUpdateTheme,
  onToggleAdmin,
  onImportBackup,
  onSeedDemo,
  onClearVotes,
  onToast,
}) {
  if (!isAdmin) {
    return (
      <section>
        <div className="card">
          <p className="sub">Admin access required.</p>
        </div>
      </section>
    );
  }

  const handleExportJson = () => {
    const payload = JSON.stringify(
      { exportedAt: new Date().toISOString(), pred: predictions, theme },
      null,
      2
    );
    const blob = new Blob([payload], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "afl_brownlow_2027_backup.json";
    a.click();
    URL.revokeObjectURL(a.href);
    onToast("Season backup JSON downloaded");
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || typeof parsed.pred !== "object") {
        throw new Error("Invalid backup file format");
      }
      await onImportBackup(parsed);
    } catch {
      onToast("Could not import JSON backup");
    }
    e.target.value = "";
  };

  return (
    <section>
      <div className="head">
        <div>
          <h2>Admin Customisation</h2>
          <p className="sub">
            {isCloudMode
              ? "Changes sync live to Supabase for all connected devices."
              : "Theme customisation, user role management, and season backup tools."}
          </p>
        </div>
      </div>

      <div className="adm-g">
        <div className="card">
          <div className="ch">
            <div>
              <h3>Aesthetics &amp; Colour Scheme</h3>
              <p className="sub">
                Apply presets or pick custom brand colours and card radii.
              </p>
            </div>
          </div>

          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              marginBottom: 8,
              color: "var(--mut)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Presets
          </div>
          <div className="pre-g">
            {CONFIG.PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`pre ${theme.id === p.id ? "active" : ""}`}
                onClick={() => onUpdateTheme({ ...p }, `Applied ${p.name}`)}
              >
                <span className="sw" style={{ background: p.brand }} />
                <span className="sw" style={{ background: p.acc }} />
                <span>{p.name}</span>
              </button>
            ))}
          </div>

          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              marginBottom: 8,
              color: "var(--mut)",
              textTransform: "uppercase",
              letterSpacing: "0.04em",
            }}
          >
            Custom Colours
          </div>
          <div className="cp-g">
            <label className="cp">
              <span>Brand Colour</span>
              <input
                type="color"
                value={theme.brand}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", brand: e.target.value })
                }
              />
            </label>
            <label className="cp">
              <span>Accent Colour</span>
              <input
                type="color"
                value={theme.acc}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", acc: e.target.value })
                }
              />
            </label>
            <label className="cp">
              <span>Light Background</span>
              <input
                type="color"
                value={theme.bgL}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", bgL: e.target.value })
                }
              />
            </label>
            <label className="cp">
              <span>Dark Background</span>
              <input
                type="color"
                value={theme.bgD}
                onChange={(e) =>
                  onUpdateTheme({ ...theme, id: "custom", bgD: e.target.value })
                }
              />
            </label>
          </div>

          <div className="fg">
            <label htmlFor="cRad">Card Corner Style</label>
            <select
              id="cRad"
              className="sel"
              value={theme.rad}
              onChange={(e) =>
                onUpdateTheme({ ...theme, rad: Number(e.target.value) })
              }
            >
              <option value={6}>Sharp (6px)</option>
              <option value={12}>Rounded (12px)</option>
              <option value={18}>Soft (18px)</option>
            </select>
          </div>

          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() =>
                onUpdateTheme({ ...DEFAULT_THEME }, "Theme reset to defaults")
              }
            >
              Reset Defaults
            </button>
          </div>
        </div>

        <div className="rd-col">
          <div className="card">
            <div className="ch">
              <div>
                <h3>User Accounts &amp; Roles</h3>
                <p className="sub">
                  Manage admin privileges for the 4 predictor seats.
                </p>
              </div>
            </div>
            {CONFIG.USERS.map((seat) => {
              const prof = profiles[seat] || {};
              const isPrimary = CONFIG.ADMINS.includes(seat);
              const votedCount = Object.values(predictions[seat] || {}).filter(
                (e) => e && e.ok
              ).length;

              return (
                <div key={seat} className="u-row">
                  <div>
                    <strong>{seat}</strong>
                    <div className="sub" style={{ fontSize: 12 }}>
                      {prof.claimed && prof.email
                        ? prof.email
                        : "Not signed up yet"}{" "}
                      · {votedCount} confirmed
                    </div>
                  </div>
                  <div>
                    {isPrimary ? (
                      <span className="role">Primary Admin</span>
                    ) : (
                      <label
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: prof.claimed ? "pointer" : "not-allowed",
                          opacity: prof.claimed ? 1 : 0.55,
                        }}
                      >
                        <input
                          type="checkbox"
                          disabled={!prof.claimed}
                          checked={Boolean(prof.is_admin)}
                          onChange={(e) => onToggleAdmin(seat, e.target.checked)}
                        />
                        Admin
                      </label>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="card">
            <div className="ch">
              <div>
                <h3>Season Data &amp; Backup</h3>
                <p className="sub">
                  Export or import season JSON backups, or load sample R1&ndash;R5
                  data.
                </p>
              </div>
            </div>
            <div className="bar-group">
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleExportJson}
              >
                Export Backup JSON
              </button>
              <label className="btn btn-sm" style={{ cursor: "pointer" }}>
                Import / Merge JSON
                <input
                  type="file"
                  accept=".json,application/json"
                  hidden
                  onChange={handleFileChange}
                />
              </label>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onSeedDemo}
              >
                Load Sample R1&ndash;R5
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => {
                  if (
                    window.confirm(
                      "Clear all confirmed and draft votes for every predictor?"
                    )
                  ) {
                    onClearVotes();
                  }
                }}
              >
                Clear All Votes
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
