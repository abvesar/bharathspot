import type { CurrencyCode, ResourceSeries } from "../types";
import { formatMoney } from "../utils/formatCurrency";

interface SpotHistoryChartProps {
  resources: ResourceSeries[];
  currency: CurrencyCode;
  usdToInr: number;
}

const SERIES_COLORS = ["#1d4ed8", "#047857", "#d97706", "#7c3aed"];

export function SpotHistoryChart({
  resources,
  currency,
  usdToInr,
}: SpotHistoryChartProps) {
  const candidates = [...resources]
    .filter((r) => r.historical_spot_prices.length >= 2)
    .sort((a, b) => a.normalized_compute_cost - b.normalized_compute_cost)
    .slice(0, 4);

  if (candidates.length === 0) return null;

  const width = 560;
  const height = 225;
  const padLeft = 64;
  const padRight = 18;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allPrices = candidates.flatMap((c) => c.historical_spot_prices);
  const minP = Math.min(...allPrices);
  const maxP = Math.max(...allPrices);
  const span = maxP - minP || 0.01;
  const yTicks = [0, 0.33, 0.67, 1].map((ratio) => minP + span * ratio);

  return (
    <section className="panel" aria-labelledby="history-chart-heading">
      <div className="chart-header">
        <h2 id="history-chart-heading">48-Hour Spot Price Volatility (Top 4 SKUs)</h2>
        <span className="kpi-badge">Hourly {currency}</span>
      </div>
      <figure className="chart-figure">
        <svg
          className="sparkline-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="48-hour spot price line chart for the four lowest normalized cost instance types"
        >
          {yTicks.map((val, idx) => {
            const y = padTop + plotH - ((val - minP) / span) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="currentColor"
                  strokeOpacity="0.12"
                  strokeDasharray={idx === 0 ? undefined : "3 3"}
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="10.5"
                  fill="currentColor"
                  opacity="0.72"
                >
                  {formatMoney(val, currency, usdToInr, currency === "INR" ? 2 : 3)}
                </text>
              </g>
            );
          })}

          {[
            { label: "-48h", x: padLeft },
            { label: "-24h", x: padLeft + plotW * 0.5 },
            { label: "Now", x: padLeft + plotW },
          ].map((tick) => (
            <text
              key={tick.label}
              x={tick.x}
              y={height - 6}
              textAnchor={tick.label === "-48h" ? "start" : tick.label === "Now" ? "end" : "middle"}
              fontSize="10.5"
              fill="currentColor"
              opacity="0.68"
            >
              {tick.label}
            </text>
          ))}

          {candidates.map((sku, idx) => {
            const pts = sku.historical_spot_prices;
            const coords = pts.map((p, i) => ({
              x: padLeft + (i / Math.max(1, pts.length - 1)) * plotW,
              y: padTop + plotH - ((p - minP) / span) * plotH,
            }));
            const d = coords
              .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
              .join(" ");
            const last = coords[coords.length - 1];
            const color = SERIES_COLORS[idx % SERIES_COLORS.length];

            return (
              <g key={`${sku.provider}-${sku.region}-${sku.instance_type}`}>
                <path d={d} fill="none" stroke={color} strokeWidth="2.2" />
                {last && <circle cx={last.x} cy={last.y} r="3.5" fill={color} />}
              </g>
            );
          })}
        </svg>

        <div className="legend-row">
          {candidates.map((sku, idx) => (
            <span
              key={`${sku.provider}-${sku.region}-${sku.instance_type}`}
              className="legend-chip"
            >
              <span
                className="legend-swatch"
                style={{ backgroundColor: SERIES_COLORS[idx % SERIES_COLORS.length] }}
                aria-hidden="true"
              />
              <span>
                {sku.provider} · {sku.instance_type} · {sku.region_label} (σ=
                {sku.spot_volatility.toFixed(4)})
              </span>
            </span>
          ))}
        </div>

        <figcaption>
          Hourly Spot price movement across the lowest normalized-cost SKUs. Lower price standard
          deviation (σ) supports a higher Spot node ratio under strict SLA limits.
        </figcaption>
      </figure>
    </section>
  );
}
