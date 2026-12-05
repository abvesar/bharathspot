import type { CurrencyCode, RankedConfiguration } from "../types";
import { formatMoney } from "../utils/formatCurrency";

interface CostComparisonBarsProps {
  configs: RankedConfiguration[];
  currency: CurrencyCode;
  usdToInr: number;
}

export function CostComparisonBars({
  configs,
  currency,
  usdToInr,
}: CostComparisonBarsProps) {
  const topConfigs = configs.slice(0, 6);
  if (topConfigs.length === 0) return null;

  const maxCost = Math.max(...topConfigs.map((c) => c["Pure_OD_Hourly($)"]), 1);

  return (
    <section className="panel" aria-labelledby="cost-chart-heading">
      <div className="chart-header">
        <h2 id="cost-chart-heading">Hourly Spend: Pure On-Demand vs. Optimized Mix</h2>
        <span className="kpi-badge">{currency} / hr</span>
      </div>
      <figure className="chart-figure">
        <div className="cost-bar-list">
          {topConfigs.map((item) => {
            const odPct = Math.min(100, (item["Pure_OD_Hourly($)"] / maxCost) * 100);
            const optPct = Math.min(100, (item["Optimized_Hourly($)"] / maxCost) * 100);
            const optLabel = formatMoney(item["Optimized_Hourly($)"], currency, usdToInr, 2);
            const odLabel = formatMoney(item["Pure_OD_Hourly($)"], currency, usdToInr, 2);
            return (
              <div
                key={`${item.Provider}-${item.Region}-${item.Instance_Type}`}
                className="cost-bar-item"
              >
                <div className="cost-bar-meta">
                  <span>
                    {item.Provider} · {item.Instance_Type} · {item.Region_Label}
                  </span>
                  <span>
                    {optLabel}/hr <span className="field-hint">vs {odLabel}</span>{" "}
                    <span className="savings-pill">
                      (-{item["Cost_Reduction(%)"].toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <div
                  className="cost-bar-track"
                  aria-label={`${item.Instance_Type} in ${item.Region_Label}: optimized ${optLabel} per hour vs ${odLabel} on-demand`}
                >
                  <div className="cost-bar-od" style={{ width: `${odPct}%` }} />
                  <div className="cost-bar-opt" style={{ width: `${optPct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
        <figcaption>
          Top 6 SLA-compliant instance mixes comparing full On-Demand spend (muted bar) against the
          Monte Carlo Spot + On-Demand mix (gradient bar).
        </figcaption>
      </figure>
    </section>
  );
}
