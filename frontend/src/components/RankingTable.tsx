import { useMemo, useState } from "react";
import type { CurrencyCode, RankedConfiguration } from "../types";
import { formatMoney } from "../utils/formatCurrency";

type SortColumn =
  | "Instance_Type"
  | "Provider"
  | "Region_Label"
  | "Total_Nodes"
  | "Pure_OD_Hourly($)"
  | "Optimized_Hourly($)"
  | "Cost_Reduction(%)"
  | "Norm_Compute_Cost($)"
  | "Spot_Volatility"
  | "SLA_Breach_Prob(%)";

type SortDirection = "ascending" | "descending";

interface RankingTableProps {
  rows: RankedConfiguration[];
  topInstanceKey: string | null;
  currency: CurrencyCode;
  usdToInr: number;
  onAnnounce: (message: string) => void;
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

export function RankingTable({
  rows,
  topInstanceKey,
  currency,
  usdToInr,
  onAnnounce,
}: RankingTableProps) {
  const [sortCol, setSortCol] = useState<SortColumn>("Optimized_Hourly($)");
  const [sortDir, setSortDir] = useState<SortDirection>("ascending");
  const [providerFilter, setProviderFilter] = useState<string>("all");

  const columns: Array<{ key: SortColumn; label: string; type: "string" | "number" }> = [
    { key: "Instance_Type", label: "Instance SKU", type: "string" },
    { key: "Provider", label: "Provider", type: "string" },
    { key: "Region_Label", label: "Region", type: "string" },
    { key: "Total_Nodes", label: "Topology (Spot / OD)", type: "number" },
    { key: "Pure_OD_Hourly($)", label: `Pure OD (${currency}/hr)`, type: "number" },
    { key: "Optimized_Hourly($)", label: `Optimized (${currency}/hr)`, type: "number" },
    { key: "Cost_Reduction(%)", label: "Savings", type: "number" },
    { key: "Norm_Compute_Cost($)", label: `Norm. Cost (${currency})`, type: "number" },
    { key: "Spot_Volatility", label: "Volatility (σ)", type: "number" },
    { key: "SLA_Breach_Prob(%)", label: "SLA Breach", type: "number" },
  ];

  const filteredAndSorted = useMemo(() => {
    const filtered =
      providerFilter === "all"
        ? rows
        : rows.filter((r) => r.Provider.toLowerCase() === providerFilter);

    const factor = sortDir === "ascending" ? 1 : -1;
    const isNum = sortCol !== "Instance_Type" && sortCol !== "Provider" && sortCol !== "Region_Label";

    return [...filtered].sort((a, b) => {
      const va = a[sortCol];
      const vb = b[sortCol];
      if (isNum) {
        return factor * (Number(va) - Number(vb));
      }
      return factor * collator.compare(String(va), String(vb));
    });
  }, [rows, providerFilter, sortCol, sortDir]);

  function handleSort(col: SortColumn, label: string) {
    const nextDir: SortDirection =
      sortCol === col && sortDir === "ascending" ? "descending" : "ascending";
    setSortCol(col);
    setSortDir(nextDir);
    onAnnounce(`Sorted by ${label}, ${nextDir}, ${filteredAndSorted.length} rows`);
  }

  function exportCsv() {
    const headers = [
      "Provider",
      "Region",
      "Region_Label",
      "Instance_Type",
      "Total_Nodes",
      "Spot_Nodes",
      "OD_Nodes",
      `Pure_OD_Hourly_${currency}`,
      `Optimized_Hourly_${currency}`,
      "Cost_Reduction_Pct",
      "Spot_Volatility",
      "SLA_Breach_Prob_Pct",
    ];
    const mult = currency === "INR" ? usdToInr : 1;
    const csvRows = [
      headers.join(","),
      ...filteredAndSorted.map((r) =>
        [
          r.Provider,
          r.Region,
          `"${r.Region_Label}"`,
          r.Instance_Type,
          r.Total_Nodes,
          r.Spot_Nodes,
          r.OD_Nodes,
          (r["Pure_OD_Hourly($)"] * mult).toFixed(2),
          (r["Optimized_Hourly($)"] * mult).toFixed(2),
          r["Cost_Reduction(%)"].toFixed(2),
          r.Spot_Volatility.toFixed(5),
          r["SLA_Breach_Prob(%)"].toFixed(2),
        ].join(",")
      ),
    ];
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `bharatspot-ranking-${currency.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    onAnnounce(`Exported ${filteredAndSorted.length} rows to CSV.`);
  }

  return (
    <section className="panel" aria-labelledby="ranking-table-heading">
      <div className="table-header-bar">
        <h2 id="ranking-table-heading">Multi-Index Provider &amp; Region Ranking</h2>
        <div className="table-actions">
          <label htmlFor="provider-filter" className="visually-hidden">
            Filter table by cloud provider
          </label>
          <select
            id="provider-filter"
            className="filter-select"
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
          >
            <option value="all">All Providers ({rows.length})</option>
            <option value="aws">AWS</option>
            <option value="azure">Azure</option>
            <option value="gcp">GCP</option>
          </select>
          <button type="button" className="secondary-btn" onClick={exportCsv}>
            Export CSV
          </button>
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-labelledby="ranking-table-caption"
        className="table-wrapper"
      >
        <table className="ranking-table">
          <caption id="ranking-table-caption">
            SLA-compliant Spot + On-Demand cluster topologies ranked by lowest hourly spend
          </caption>
          <thead>
            <tr>
              {columns.map((col) => {
                const isSorted = sortCol === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    data-type={col.type}
                    aria-sort={isSorted ? sortDir : undefined}
                  >
                    <button
                      type="button"
                      className="sort-btn"
                      aria-description="Sortable"
                      onClick={() => handleSort(col.key, col.label)}
                    >
                      <span>{col.label}</span>
                      <svg
                        className="sort-icon"
                        viewBox="0 0 16 16"
                        fill="currentColor"
                        aria-hidden="true"
                      >
                        <path d="M8 3.5l4.5 5.5h-9L8 3.5z" />
                      </svg>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filteredAndSorted.map((row) => {
              const key = `${row.Provider}-${row.Region}-${row.Instance_Type}`;
              const isTop = key === topInstanceKey;
              return (
                <tr key={key} className={isTop ? "top-row" : undefined}>
                  <th scope="row">
                    {row.Instance_Type}
                    {isTop ? " (Optimal)" : ""}
                  </th>
                  <td>
                    <span className="badge-provider">{row.Provider}</span>
                  </td>
                  <td>{row.Region_Label}</td>
                  <td>
                    {row.Spot_Nodes} Spot + {row.OD_Nodes} OD ({row.Total_Nodes})
                  </td>
                  <td>{formatMoney(row["Pure_OD_Hourly($)"], currency, usdToInr, 2)}</td>
                  <td>{formatMoney(row["Optimized_Hourly($)"], currency, usdToInr, 2)}</td>
                  <td>
                    <span className="status-pill safe">
                      -{row["Cost_Reduction(%)"].toFixed(1)}%
                    </span>
                  </td>
                  <td>
                    {formatMoney(
                      row["Norm_Compute_Cost($)"],
                      currency,
                      usdToInr,
                      currency === "INR" ? 3 : 5
                    )}
                  </td>
                  <td>{row.Spot_Volatility.toFixed(5)}</td>
                  <td>{row["SLA_Breach_Prob(%)"].toFixed(2)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
