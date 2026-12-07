import { useState } from "react";
import { CONFIG } from "../data/config";

export function AuthModal({
  claimedSeats,
  isCloudMode,
  onSignIn,
  onSignUp,
  onQuickDemo,
}) {
  const availableSeats = CONFIG.USERS.filter((u) => !claimedSeats.includes(u));
  const [mode, setMode] = useState(claimedSeats.length > 0 ? "login" : "signup");
  const [seat, setSeat] = useState(availableSeats[0] || "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError("");
    setInfo("");
    if (nextMode === "signup" && !availableSeats.includes(seat)) {
      setSeat(availableSeats[0] || "");
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      await onSignIn({ email, password });
    } catch (err) {
      setError(err.message || "Could not sign in.");
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (password !== password2) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await onSignUp({ seat, email, password });
      if (res?.needsEmailConfirmation) {
        setInfo(
          "Account created! Check your inbox to confirm your email, then log in."
        );
        setMode("login");
      }
    } catch (err) {
      setError(err.message || "Could not create account.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bd">
      <div className="mod" role="dialog" aria-modal="true" aria-label="Sign In">
        <div className="mod-head">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              className="mark"
              style={{ width: 32, height: 32, fontSize: 12 }}
              aria-hidden="true"
            >
              BM
            </div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              {mode === "signup" ? "Claim Your Seat" : "Sign In"}
            </h2>
          </div>
          <div className="seg">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => switchMode("login")}
            >
              Log In
            </button>
            <button
              type="button"
              className={mode === "signup" ? "active" : ""}
              onClick={() => switchMode("signup")}
            >
              Sign Up
            </button>
          </div>
        </div>

        {info && <div className="okm">{info}</div>}

        {mode === "login" ? (
          <form onSubmit={handleLogin}>
            <div className="fg">
              <label htmlFor="liEmail">Email</label>
              <input
                id="liEmail"
                type="email"
                className="inp"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="fg">
              <label htmlFor="liPass">Password</label>
              <input
                id="liPass"
                type="password"
                className="inp"
                required
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error && <div className="err">{error}</div>}
            <button
              type="submit"
              className="btn btn-p"
              style={{ width: "100%" }}
              disabled={busy}
            >
              {busy ? "Signing in..." : "Log In"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignup}>
            <div className="fg">
              <label htmlFor="suSeat">Select Your Predictor Seat</label>
              <select
                id="suSeat"
                className="sel"
                required
                disabled={availableSeats.length === 0}
                value={seat}
                onChange={(e) => setSeat(e.target.value)}
              >
                {availableSeats.length > 0 ? (
                  availableSeats.map((u) => (
                    <option key={u} value={u}>
                      {u}
                      {CONFIG.ADMINS.includes(u) ? " (Primary Admin)" : ""}
                    </option>
                  ))
                ) : (
                  <option value="">All 4 seats are already claimed</option>
                )}
              </select>
            </div>
            <div className="fg">
              <label htmlFor="suEmail">Email</label>
              <input
                id="suEmail"
                type="email"
                className="inp"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="fg">
              <label htmlFor="suPass">Password (min 6 characters)</label>
              <input
                id="suPass"
                type="password"
                className="inp"
                required
                minLength={6}
                placeholder="Create password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="fg">
              <label htmlFor="suPass2">Confirm Password</label>
              <input
                id="suPass2"
                type="password"
                className="inp"
                required
                minLength={6}
                placeholder="Confirm password"
                value={password2}
                onChange={(e) => setPassword2(e.target.value)}
              />
            </div>
            {error && <div className="err">{error}</div>}
            <button
              type="submit"
              className="btn btn-p"
              style={{ width: "100%" }}
              disabled={busy || availableSeats.length === 0}
            >
              {busy ? "Creating account..." : "Create Account"}
            </button>
          </form>
        )}

        <div
          style={{
            marginTop: 14,
            paddingTop: 14,
            borderTop: "1px solid var(--bd)",
          }}
        >
          {!isCloudMode ? (
            <>
              <div
                className="sub"
                style={{ fontSize: 12, marginBottom: 8, fontWeight: 600 }}
              >
                Local Preview Mode (Supabase not yet configured in .env)
              </div>
              <div className="bar-group">
                <button
                  type="button"
                  className="btn"
                  style={{ flex: 1 }}
                  onClick={() => onQuickDemo(false)}
                >
                  Enter as Gunners
                </button>
                <button
                  type="button"
                  className="btn btn-ok"
                  style={{ flex: 1 }}
                  onClick={() => onQuickDemo(true)}
                >
                  Demo + R1&ndash;R5 Votes
                </button>
              </div>
            </>
          ) : (
            <p className="sub" style={{ fontSize: 12 }}>
              Connected to Supabase cloud sync. Sign-ups are locked to the 4
              predictor seats (Gunners, Rags, Niko, Jarrod).
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
