import { Component } from "react";

const CHUNK_RELOAD_KEY = "brownlow_chunk_reload_ts";

function isChunkLoadError(err) {
  const msg = String(err?.message || err || "");
  return (
    /Failed to fetch dynamically imported module/i.test(msg) ||
    /Importing a module script failed/i.test(msg) ||
    /Loading chunk [\d]+ failed/i.test(msg) ||
    /ChunkLoadError/i.test(err?.name || "")
  );
}

/**
 * Graceful React Error Boundary with automatic single-shot recovery
 * for stale lazy-chunk 404s after a fresh Vercel deployment.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, isChunkError: false, errorMsg: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      isChunkError: isChunkLoadError(error),
      errorMsg: error?.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(error) {
    if (isChunkLoadError(error) && typeof window !== "undefined") {
      try {
        const lastTs = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || "0");
        const now = Date.now();
        // Auto-reload once if we haven't already reloaded in the last 30s
        if (now - lastTs > 30000) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
          window.location.reload();
        }
      } catch {
        // Ignore sessionStorage restrictions
      }
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, isChunkError: false, errorMsg: "" });
    this.props.onReset?.();
  };

  handleHardReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { isChunkError, errorMsg } = this.state;

    return (
      <div
        className="card"
        role="alert"
        style={{
          margin: "20px auto",
          maxWidth: 460,
          textAlign: "center",
          padding: "24px 20px",
        }}
      >
        <div style={{ fontSize: 28, marginBottom: 8 }} aria-hidden="true">
          {isChunkError ? "🔄" : "⚠️"}
        </div>
        <h3 style={{ margin: "0 0 6px", fontSize: 16 }}>
          {isChunkError ? "New version available" : "Something hit a snag"}
        </h3>
        <p className="sub" style={{ marginBottom: 16 }}>
          {isChunkError
            ? "A fresh app update just went live. Reload to pick up the latest version."
            : errorMsg || "This view couldn't render cleanly."}
        </p>
        <div
          className="bar-group"
          style={{ justifyContent: "center", gap: 8 }}
        >
          <button
            type="button"
            className="btn btn-p btn-sm"
            onClick={this.handleHardReload}
          >
            Reload App
          </button>
          {!isChunkError && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={this.handleReset}
            >
              Try Again
            </button>
          )}
        </div>
      </div>
    );
  }
}
