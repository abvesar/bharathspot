import { useEffect, useState } from "react";
import type { CurrencyCode, LiveVolatilitySnapshot, RegionScope } from "../types";
import { formatMoney } from "../utils/formatCurrency";

interface LiveVolatilityPanelProps {
  providers: string[];
  regionScope: RegionScope;
  currency: CurrencyCode;
  usdToInr: number;
  onSyncOptimizer: () => void;
  onAnnounce: (msg: string) => void;
}

function formatTimeOnlyIST(isoString?: string): string {
  if (!isoString) return "";
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return "";
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(dt);
}

function MiniSparkline({ values, risk }: { values: number[]; risk: string }) {
  if (values.length < 2) return null;
  const w = 132;
  const h = 34;
  const pad = 3;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 0.001;

  const coords = values.map((v, idx) => ({
    x: pad + (idx / (values.length - 1)) * (w - pad * 2),
    y: h - pad - ((v - min) / span) * (h - pad * 2),
  }));
  const d = coords
    .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1];
  const strokeColor =
    risk === "Elevated"
      ? "var(--danger)"
      : risk === "Moderate"
        ? "var(--warning)"
        : "var(--success)";

  return (
    <svg
      className="mini-sparkline"
      viewBox={`0 0 ${w} ${h}`}
      role="img"
      aria-label="Recent 48-tick live spot price trend"
    >
      <path d={d} fill="none" stroke={strokeColor} strokeWidth="2" strokeLinecap="round" />
      {last && <circle cx={last.x} cy={last.y} r="3" fill={strokeColor} />}
    </svg>
  );
}

export function LiveVolatilityPanel({
  providers,
  regionScope,
  currency,
  usdToInr,
  onSyncOptimizer,
  onAnnounce,
}: LiveVolatilityPanelProps) {
  const [snapshot, setSnapshot] = useState<LiveVolatilitySnapshot | null>(null);
  const [isLive, setIsLive] = useState<boolean>(true);
  const [intervalSec, setIntervalSec] = useState<number>(3);
  const [shockMultiplier, setShockMultiplier] = useState<number>(1.0);
  const [connectionState, setConnectionState] = useState<"streaming" | "paused" | "reconnecting">(
    "streaming"
  );

  const providersParam = providers.length > 0 ? providers.join(",") : "aws,azure,gcp";

  useEffect(() => {
    let active = true;

    async function fetchInitial() {
      try {
        const resp = await fetch(
          `/api/volatility/live?providers=${encodeURIComponent(providersParam)}&region_scope=${regionScope}&advance=false`
        );
        if (!resp.ok) return;
        const json: LiveVolatilitySnapshot = await resp.json();
        if (active) setSnapshot(json);
      } catch {
        // Ignore transient fetch errors; stream handles reconnects
      }
    }

    void fetchInitial();

    if (!isLive) {
      setConnectionState("paused");
      return () => {
        active = false;
      };
    }

    setConnectionState("streaming");
    const streamUrl = `/api/volatility/stream?providers=${encodeURIComponent(providersParam)}&region_scope=${regionScope}&interval_sec=${intervalSec}&shock=${shockMultiplier}`;
    const eventSource = new EventSource(streamUrl);

    eventSource.onmessage = (event) => {
      if (!active) return;
      try {
        const parsed: LiveVolatilitySnapshot = JSON.parse(event.data);
        setSnapshot(parsed);
        setConnectionState("streaming");
      } catch {
        // Ignore malformed SSE frame
      }
    };

    eventSource.onerror = () => {
      if (active) setConnectionState("reconnecting");
    };

    return () => {
      active = false;
      eventSource.close();
    };
  }, [providersParam, regionScope, isLive, intervalSec, shockMultiplier]);

  function toggleLive() {
    const next = !isLive;
    setIsLive(next);
    onAnnounce(next ? "Live spot volatility stream resumed." : "Live spot volatility stream paused.");
  }

  const visibleItems = snapshot?.items.slice(0, 8) ?? [];

  return (
    <section className="panel live-panel" aria-labelledby="live-vol-heading">
      <div className="live-header">
        <div className="live-title-group">
          <div className="live-badge-row">
            <span
              className={`live-indicator ${isLive ? "active" : "paused"}`}
              aria-label={isLive ? "Live stream active" : "Live stream paused"}
            >
              <span className="live-dot" aria-hidden="true" />
              <span>
                {connectionState === "paused"
                  ? "PAUSED"
                  : connectionState === "reconnecting"
                    ? "RECONNECTING"
                    : "LIVE FEED"}
              </span>
            </span>
            {snapshot && (
              <span className="live-meta-text">
                Tick #{snapshot.tick_count} · {formatTimeOnlyIST(snapshot.updated_at_ist)} IST
              </span>
            )}
          </div>
          <h2 id="live-vol-heading">Live Spot Price Volatility Telemetry</h2>
        </div>

        <div className="live-controls">
          <button
            type="button"
            className="secondary-btn"
            aria-pressed={isLive}
            onClick={toggleLive}
          >
            {isLive ? "Pause Feed" : "Resume Feed"}
          </button>

          <label htmlFor="live-interval" className="visually-hidden">
            Stream refresh interval
          </label>
          <select
            id="live-interval"
            className="filter-select"
            value={intervalSec}
            onChange={(e) => setIntervalSec(Number(e.target.value))}
          >
            <option value={2}>2s ticks</option>
            <option value={3}>3s ticks</option>
            <option value={5}>5s ticks</option>
          </select>

          <label htmlFor="market-regime" className="visually-hidden">
            Market volatility regime
          </label>
          <select
            id="market-regime"
            className="filter-select"
            value={shockMultiplier}
            onChange={(e) => setShockMultiplier(Number(e.target.value))}
          >
            <option value={1.0}>Normal Market (1.0x)</option>
            <option value={1.8}>Peak Demand (1.8x)</option>
            <option value={2.8}>Capacity Crunch (2.8x)</option>
          </select>

          <button type="button" className="primary-btn compact-btn" onClick={onSyncOptimizer}>
            Sync Optimizer to Live
          </button>
        </div>
      </div>

      {snapshot && (
        <>
          <div className="live-summary-strip">
            <div className="live-stat-box">
              <span className="kpi-label">Market Avg Volatility (σ)</span>
              <span className="live-stat-val">
                {snapshot.summary.avg_volatility.toFixed(5)}
              </span>
            </div>
            <div className="live-stat-box">
              <span className="kpi-label">Most Stable SKU</span>
              <span className="live-stat-val-sm">
                {snapshot.summary.lowest_volatility_sku ?? "—"} (
                {snapshot.summary.lowest_volatility_value.toFixed(4)})
              </span>
            </div>
            <div className="live-stat-box">
              <span className="kpi-label">Peak Volatility / Alerts</span>
              <span className="live-stat-val-sm">
                {snapshot.summary.highest_volatility_sku ?? "—"} ·{" "}
                {snapshot.summary.elevated_risk_count} Elevated
              </span>
            </div>
          </div>

          <div className="live-ticker-grid">
            {visibleItems.map((item) => {
              const deltaSign = item.delta_pct > 0 ? "▲ +" : item.delta_pct < 0 ? "▼ " : "• ";
              const deltaClass =
                item.delta_pct > 0
                  ? "delta-up"
                  : item.delta_pct < 0
                    ? "delta-down"
                    : "delta-flat";
              const riskClass =
                item.risk_level === "Elevated"
                  ? "risk-elevated"
                  : item.risk_level === "Moderate"
                    ? "risk-moderate"
                    : "risk-low";

              return (
                <article
                  key={`${item.provider}-${item.region}-${item.instance_type}`}
                  className="live-sku-card"
                >
                  <div className="live-sku-top">
                    <div>
                      <div className="live-sku-name">
                        <span className="badge-provider">{item.provider}</span>{" "}
                        <strong>{item.instance_type}</strong>
                      </div>
                      <div className="field-hint">{item.region_label}</div>
                    </div>
                    <span className={`risk-badge ${riskClass}`}>{item.risk_level} Risk</span>
                  </div>

                  <div className="live-sku-mid">
                    <div>
                      <div className="live-price">
                        {formatMoney(item.spot_price, currency, usdToInr, 2)}/hr
                      </div>
                      <div className={`live-delta ${deltaClass}`}>
                        {deltaSign}
                        {item.delta_pct.toFixed(2)}% tick
                      </div>
                    </div>
                    <MiniSparkline values={item.history} risk={item.risk_level} />
                  </div>

                  <div className="live-sku-foot">
                    <span>
                      σ = <strong>{item.spot_volatility.toFixed(5)}</strong> ({item.volatility_trend})
                    </span>
                    <span>Eviction ~{item.eviction_prob_hourly_pct.toFixed(2)}%/hr</span>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
