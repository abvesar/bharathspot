import { FormEvent, useEffect, useState } from "react";
import { CostComparisonBars } from "./components/CostComparisonBars";
import { LiveVolatilityPanel } from "./components/LiveVolatilityPanel";
import { RankingTable } from "./components/RankingTable";
import { SpotHistoryChart } from "./components/SpotHistoryChart";
import type { CurrencyCode, OptimizeResponse, RegionScope } from "./types";
import { formatCompactMoney, formatISTTime, formatMoney } from "./utils/formatCurrency";

type ThemeMode = "system" | "light" | "dark";

const ALL_PROVIDERS = [
  { id: "aws", label: "AWS" },
  { id: "azure", label: "Azure" },
  { id: "gcp", label: "GCP" },
];

const WORKLOAD_PRESETS = [
  { label: "Startup (32 vCPU / 128 GB)", vcpus: 32, ram: 128 },
  { label: "Production (64 vCPU / 256 GB)", vcpus: 64, ram: 256 },
  { label: "Scale-Up (128 vCPU / 512 GB)", vcpus: 128, ram: 512 },
  { label: "Enterprise (256 vCPU / 1 TB)", vcpus: 256, ram: 1024 },
];

export function App() {
  const [theme, setTheme] = useState<ThemeMode>("system");
  const [currency, setCurrency] = useState<CurrencyCode>("INR");
  const [usdToInr, setUsdToInr] = useState<number>(84.5);
  const [regionScope, setRegionScope] = useState<RegionScope>("india");
  const [selectedProviders, setSelectedProviders] = useState<string[]>(["aws", "azure", "gcp"]);
  const [vcpus, setVcpus] = useState<number>(64);
  const [ramGb, setRamGb] = useState<number>(256);
  const [maxSlaBreach, setMaxSlaBreach] = useState<number>(1.0);
  const [downtimeLimit, setDowntimeLimit] = useState<number>(1.5);
  const [minGpuVram, setMinGpuVram] = useState<number>(0);
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [includeGst, setIncludeGst] = useState<boolean>(false);

  const [data, setData] = useState<OptimizeResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>("");

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") {
      root.removeAttribute("data-theme");
    } else {
      root.setAttribute("data-theme", theme);
    }
  }, [theme]);

  async function runOptimization(
    provList = selectedProviders,
    targetVcpus = vcpus,
    targetRam = ramGb,
    slaPct = maxSlaBreach,
    downtimeHrs = downtimeLimit,
    scope = regionScope,
    fxRate = usdToInr,
    useLiveFeed = false
  ) {
    if (provList.length === 0) {
      setError("Select at least one cloud provider to optimize.");
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const resp = await fetch("/api/optimize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providers: provList,
          vcpus: targetVcpus,
          ram_gb: targetRam,
          max_sla_breach_pct: slaPct,
          downtime_limit_hours: downtimeHrs,
          n_simulations: 10000,
          region_scope: scope,
          usd_to_inr: fxRate,
          use_live_feed: useLiveFeed,
          min_gpu_vram_gb: minGpuVram,
          include_gst: includeGst,
          discount_pct: discountPct,
          save_archive: true,
        }),
      });

      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({}));
        throw new Error(errBody.detail || `Optimization failed (HTTP ${resp.status})`);
      }

      const json: OptimizeResponse = await resp.json();
      setData(json);
      if (json.top_recommendation) {
        setLiveStatus(
          `Simulation complete. Optimal mix is ${json.top_recommendation.Provider} ${json.top_recommendation.Instance_Type} in ${json.top_recommendation.Region_Label}.`
        );
      } else {
        setLiveStatus("Simulation complete. No instance met the SLA breach limit.");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to run optimization";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void runOptimization();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleProvider(id: string) {
    setSelectedProviders((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void runOptimization();
  }

  const top = data?.top_recommendation ?? null;
  const topKey = top ? `${top.Provider}-${top.Region}-${top.Instance_Type}` : null;
  const spotSharePct = top && top.Total_Nodes > 0 ? (top.Spot_Nodes / top.Total_Nodes) * 100 : 0;
  const monthlyOptimizedUsd = top ? top["Optimized_Hourly($)"] * 720 : 0;
  const annualSavingsUsd = top ? top["Monthly_Savings($)"] * 12 : 0;

  return (
    <>
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main dashboard
      </a>

      <div role="status" aria-live="polite" aria-atomic="true" className="visually-hidden">
        {liveStatus}
      </div>

      <header className="app-header">
        <div className="header-inner">
          <div className="brand-lockup">
            <span className="brand-badge" aria-hidden="true">
              IN
            </span>
            <div>
              <div className="brand-title-row">
                <span className="brand-title">BharatSpot FinOps</span>
                <span className="region-tag">India Cloud Economics</span>
              </div>
              <div className="brand-subtitle">
                Mumbai · Hyderabad · Pune · Chennai · Delhi NCR · 10,000-Run Monte Carlo Engine
              </div>
            </div>
          </div>

          <div className="header-controls">
            <div className="segmented-group" role="group" aria-label="Display currency">
              {(["INR", "USD"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  className="seg-btn"
                  aria-pressed={currency === code}
                  onClick={() => setCurrency(code)}
                >
                  {code === "INR" ? "₹ INR" : "$ USD"}
                </button>
              ))}
            </div>

            <div className="segmented-group" role="group" aria-label="Color theme">
              {(["system", "light", "dark"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className="seg-btn"
                  aria-pressed={theme === mode}
                  onClick={() => setTheme(mode)}
                >
                  {mode[0].toUpperCase() + mode.slice(1)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <div className="app-shell">
        <aside className="panel sidebar-panel" aria-labelledby="workload-config-heading">
          <h2 id="workload-config-heading" className="panel-heading">
            Workload &amp; SLA Parameters
          </h2>

          <form className="config-form" onSubmit={handleSubmit}>
            <fieldset className="fieldset-group">
              <legend>Cloud Providers</legend>
              <div className="provider-checks">
                {ALL_PROVIDERS.map((prov) => (
                  <label key={prov.id} htmlFor={`prov-${prov.id}`} className="check-label">
                    <input
                      id={`prov-${prov.id}`}
                      type="checkbox"
                      checked={selectedProviders.includes(prov.id)}
                      onChange={() => toggleProvider(prov.id)}
                    />
                    <span>{prov.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset className="fieldset-group">
              <legend>Region Scope</legend>
              <div className="scope-options">
                <label htmlFor="scope-india" className="radio-label">
                  <input
                    id="scope-india"
                    type="radio"
                    name="region-scope"
                    checked={regionScope === "india"}
                    onChange={() => setRegionScope("india")}
                  />
                  <span>India Data Centres Only (6 regions)</span>
                </label>
                <label htmlFor="scope-all" className="radio-label">
                  <input
                    id="scope-all"
                    type="radio"
                    name="region-scope"
                    checked={regionScope === "all"}
                    onChange={() => setRegionScope("all")}
                  />
                  <span>India + US Benchmarks (9 regions)</span>
                </label>
              </div>
            </fieldset>

            <div className="field-group">
              <span className="field-hint">Cluster sizing presets</span>
              <div className="preset-row">
                {WORKLOAD_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="preset-btn"
                    onClick={() => {
                      setVcpus(preset.vcpus);
                      setRamGb(preset.ram);
                    }}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label htmlFor="vcpus-input">Target vCPUs</label>
                <input
                  id="vcpus-input"
                  type="number"
                  min={1}
                  max={4096}
                  required
                  value={vcpus}
                  onChange={(e) => setVcpus(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>

              <div className="field-group">
                <label htmlFor="ram-input">Target RAM (GB)</label>
                <input
                  id="ram-input"
                  type="number"
                  min={1}
                  max={32768}
                  step={1}
                  required
                  value={ramGb}
                  onChange={(e) => setRamGb(Math.max(1, Number(e.target.value) || 1))}
                />
              </div>
            </div>

            <div className="field-group">
              <div className="field-label-row">
                <label htmlFor="sla-range">Max SLA Breach Probability</label>
                <span>{maxSlaBreach.toFixed(1)}%</span>
              </div>
              <p id="sla-hint" className="field-hint">
                Maximum allowed breach rate across 10,000 30-day runs
              </p>
              <input
                id="sla-range"
                type="range"
                min={0}
                max={15}
                step={0.5}
                aria-describedby="sla-hint"
                value={maxSlaBreach}
                onChange={(e) => setMaxSlaBreach(Number(e.target.value))}
              />
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label htmlFor="downtime-input">Downtime Cap (h)</label>
                <input
                  id="downtime-input"
                  type="number"
                  min={0.1}
                  max={720}
                  step={0.1}
                  required
                  value={downtimeLimit}
                  onChange={(e) => setDowntimeLimit(Math.max(0.1, Number(e.target.value) || 0.1))}
                />
              </div>

              <div className="field-group">
                <label htmlFor="fx-input">USD → INR Rate</label>
                <input
                  id="fx-input"
                  type="number"
                  min={50}
                  max={200}
                  step={0.25}
                  required
                  value={usdToInr}
                  onChange={(e) => setUsdToInr(Math.max(50, Number(e.target.value) || 84.5))}
                />
              </div>
            </div>

            <div className="field-row-2">
              <div className="field-group">
                <label htmlFor="gpu-select">GPU Requirement</label>
                <select
                  id="gpu-select"
                  value={minGpuVram}
                  onChange={(e) => setMinGpuVram(Number(e.target.value))}
                >
                  <option value={0}>Any (CPU / GPU)</option>
                  <option value={16}>16+ GB VRAM</option>
                  <option value={24}>24+ GB VRAM</option>
                </select>
              </div>

              <div className="field-group">
                <label htmlFor="discount-input">EDP / CUD Disc. (%)</label>
                <input
                  id="discount-input"
                  type="number"
                  min={0}
                  max={60}
                  step={1}
                  value={discountPct}
                  onChange={(e) =>
                    setDiscountPct(Math.max(0, Math.min(60, Number(e.target.value) || 0)))
                  }
                />
              </div>
            </div>

            <label htmlFor="gst-checkbox" className="check-label">
              <input
                id="gst-checkbox"
                type="checkbox"
                checked={includeGst}
                onChange={(e) => setIncludeGst(e.target.checked)}
              />
              <span>Include 18% India GST (SAC 998315)</span>
            </label>

            <button type="submit" className="primary-btn" disabled={loading}>
              {loading ? "Running 10,000 Simulations..." : "Run Spot Optimization"}
            </button>
          </form>
        </aside>

        <main className="main-stack">
          <div className="page-title-row">
            <div>
              <p className="page-eyebrow">FinOps Execution Dashboard</p>
              <h1 id="main-content" tabIndex={-1}>
                India Cloud Spot Optimization &amp; SLA Risk
              </h1>
            </div>
            {data && (
              <div className="meta-pills">
                <span className="archive-pill">
                  Updated: {formatISTTime(data.storage_stats.timestamp) || "IST"}
                </span>
                <span className="archive-pill">
                  Parquet Snapshot: {data.storage_stats.parquet_bytes}B (
                  {data.metrics.storage_compression_ratio}x)
                </span>
              </div>
            )}
          </div>

          {error && (
            <div role="alert" className="error-banner">
              <span aria-hidden="true">!</span>
              <span>{error}</span>
            </div>
          )}

          {data && !top && (
            <div role="alert" className="error-banner">
              <span aria-hidden="true">!</span>
              <span>
                No instance configuration satisfied the {maxSlaBreach}% SLA breach constraint. Try
                increasing Max SLA Breach Probability or Downtime Cap.
              </span>
            </div>
          )}

          {top && data && (
            <>
              <section className="panel hero-card" aria-labelledby="optimal-mix-heading">
                <div className="hero-grid">
                  <div>
                    <p className="hero-kicker">Recommended Optimal Cluster Mix</p>
                    <h2 id="optimal-mix-heading" className="hero-title">
                      {top.Provider} · {top.Region_Label} — {top.Instance_Type}
                    </h2>
                    <div className="spec-chips">
                      <span className="spec-chip">{top.vCPU_Per_Node} vCPU / node</span>
                      <span className="spec-chip">{top.RAM_Per_Node_GB} GB RAM / node</span>
                      {top.GPU_VRAM_GB > 0 && (
                        <span className="spec-chip">{top.GPU_VRAM_GB} GB VRAM</span>
                      )}
                      <span className="spec-chip">
                        Spot {formatMoney(top["Spot_Price($)"], currency, usdToInr, 2)}/hr
                      </span>
                      <span className="spec-chip">
                        On-Demand {formatMoney(top["OD_Price($)"], currency, usdToInr, 2)}/hr
                      </span>
                      {data.workload.include_gst && <span className="spec-chip">+18% GST</span>}
                      {(data.workload.discount_pct ?? 0) > 0 && (
                        <span className="spec-chip">-{data.workload.discount_pct}% EDP/CUD</span>
                      )}
                    </div>
                  </div>

                  <div className="hero-financials">
                    <div className="hero-price">
                      {formatMoney(top["Optimized_Hourly($)"], currency, usdToInr, 2)}/hr
                    </div>
                    <div className="hero-subprice">
                      30-day spend {formatCompactMoney(monthlyOptimizedUsd, currency, usdToInr)} vs{" "}
                      {formatCompactMoney(top["Pure_OD_Hourly($)"] * 720, currency, usdToInr)} pure
                      On-Demand
                    </div>
                    <div className="savings-summary-row">
                      <span className="savings-pill">
                        Saves {formatCompactMoney(top["Monthly_Savings($)"], currency, usdToInr)}/mo
                      </span>
                      <span>·</span>
                      <span>
                        {formatCompactMoney(annualSavingsUsd, currency, usdToInr)}/yr projected
                      </span>
                    </div>
                  </div>
                </div>

                <div className="topology-bar-wrap">
                  <div className="topology-labels">
                    <span>
                      Cluster Topology: {top.Spot_Nodes} Spot + {top.OD_Nodes} On-Demand (
                      {top.Total_Nodes} total nodes)
                    </span>
                    <span>{spotSharePct.toFixed(0)}% Spot Allocation</span>
                  </div>
                  <div
                    className="topology-track"
                    role="img"
                    aria-label={`${top.Spot_Nodes} Spot nodes and ${top.OD_Nodes} On-Demand nodes`}
                  >
                    <div className="topology-spot" style={{ width: `${spotSharePct}%` }} />
                    <div className="topology-od" style={{ width: `${100 - spotSharePct}%` }} />
                  </div>
                </div>
              </section>

              <section aria-labelledby="core-metrics-heading">
                <h2 id="core-metrics-heading" className="visually-hidden">
                  6 Core Evaluation Metrics
                </h2>
                <div className="kpi-grid">
                  <article className="panel kpi-card">
                    <div className="kpi-top-row">
                      <span className="kpi-label">1. Total Cost Reduction</span>
                      <span className="kpi-badge">40–70% Target</span>
                    </div>
                    <span className="kpi-value">
                      {data.metrics.total_cost_reduction_pct.toFixed(2)}%
                    </span>
                    <span className="kpi-sub">Blended savings vs 100% On-Demand</span>
                  </article>

                  <article className="panel kpi-card">
                    <div className="kpi-top-row">
                      <span className="kpi-label">2. Normalized Compute Cost</span>
                      <span className="kpi-badge">{currency}/unit</span>
                    </div>
                    <span className="kpi-value">
                      {formatMoney(
                        data.metrics.normalized_compute_cost,
                        currency,
                        usdToInr,
                        currency === "INR" ? 3 : 5
                      )}
                    </span>
                    <span className="kpi-sub">Per (vCPU + 0.25·RAM) capacity unit/hr</span>
                  </article>

                  <article className="panel kpi-card">
                    <div className="kpi-top-row">
                      <span className="kpi-label">3. Spot Interruption Vol.</span>
                      <span className="kpi-badge">48h StdDev</span>
                    </div>
                    <span className="kpi-value">{data.metrics.spot_volatility.toFixed(5)}</span>
                    <span className="kpi-sub">Hourly Spot price delta volatility (σ)</span>
                  </article>

                  <article className="panel kpi-card">
                    <div className="kpi-top-row">
                      <span className="kpi-label">4. SLA Breach Probability</span>
                      <span className="kpi-badge">10,000 Runs</span>
                    </div>
                    <span className="kpi-value">
                      {data.metrics.sla_breach_prob_pct.toFixed(2)}%
                    </span>
                    <span className="kpi-sub">Cap: ≤ {maxSlaBreach.toFixed(1)}% / 30d window</span>
                  </article>

                  <article className="panel kpi-card">
                    <div className="kpi-top-row">
                      <span className="kpi-label">5. Schema Normalization</span>
                      <span className="kpi-badge">Regex ETL</span>
                    </div>
                    <span className="kpi-value">
                      {data.metrics.schema_normalization_rate_pct.toFixed(1)}%
                    </span>
                    <span className="kpi-sub">
                      {data.metrics.parsed_skus}/{data.metrics.total_raw_skus} SKUs parsed cleanly
                    </span>
                  </article>

                  <article className="panel kpi-card">
                    <div className="kpi-top-row">
                      <span className="kpi-label">6. Archive Compression</span>
                      <span className="kpi-badge">Snappy Parquet</span>
                    </div>
                    <span className="kpi-value">
                      {data.metrics.storage_compression_ratio.toFixed(2)}x
                    </span>
                    <span className="kpi-sub">
                      JSON {data.storage_stats.json_bytes}B → Parquet{" "}
                      {data.storage_stats.parquet_bytes}B
                    </span>
                  </article>
                </div>
              </section>

              <div className="charts-grid">
                <CostComparisonBars
                  configs={data.ranked_configurations}
                  currency={currency}
                  usdToInr={usdToInr}
                />
                <SpotHistoryChart
                  resources={data.resources}
                  currency={currency}
                  usdToInr={usdToInr}
                />
              </div>

              <LiveVolatilityPanel
                providers={selectedProviders}
                regionScope={regionScope}
                currency={currency}
                usdToInr={usdToInr}
                onSyncOptimizer={() =>
                  void runOptimization(
                    selectedProviders,
                    vcpus,
                    ramGb,
                    maxSlaBreach,
                    downtimeLimit,
                    regionScope,
                    usdToInr,
                    true
                  )
                }
                onAnnounce={setLiveStatus}
              />

              <RankingTable
                rows={data.ranked_configurations}
                topInstanceKey={topKey}
                currency={currency}
                usdToInr={usdToInr}
                onAnnounce={setLiveStatus}
              />
            </>
          )}
        </main>
      </div>

      <footer className="app-footer">
        <span>
          BharatSpot FinOps · India Cloud Pricing &amp; Spot SLA Optimizer (AWS, Azure, GCP)
        </span>
        <span>
          FX Reference: 1 USD = ₹{usdToInr.toFixed(2)} · Billing Horizon: 720h (30 days) · All
          timestamps in IST
        </span>
      </footer>
    </>
  );
}

export default App;
