export type CurrencyCode = "INR" | "USD";
export type RegionScope = "india" | "all";

export interface ProviderInfo {
  id: string;
  label: string;
  india_regions: string[];
  all_regions: string[];
}

export interface RankedConfiguration {
  Provider: string;
  Region: string;
  Region_Label: string;
  Instance_Type: string;
  vCPU_Per_Node: number;
  RAM_Per_Node_GB: number;
  GPU_VRAM_GB: number;
  Total_Nodes: number;
  Spot_Nodes: number;
  OD_Nodes: number;
  "Spot_Price($)": number;
  "OD_Price($)": number;
  "Pure_OD_Hourly($)": number;
  "Optimized_Hourly($)": number;
  "Monthly_Savings($)": number;
  "Cost_Reduction(%)": number;
  "Norm_Compute_Cost($)": number;
  Spot_Volatility: number;
  "SLA_Breach_Prob(%)": number;
}

export interface ResourceSeries {
  provider: string;
  region: string;
  region_label: string;
  instance_type: string;
  vcpu: number;
  ram_gb: number;
  gpu_vram_gb: number;
  on_demand_price: number;
  spot_price: number;
  normalized_compute_cost: number;
  spot_volatility: number;
  historical_spot_prices: number[];
}

export interface OptimizeMetrics {
  total_cost_reduction_pct: number;
  normalized_compute_cost: number;
  spot_volatility: number;
  sla_breach_prob_pct: number;
  schema_normalization_rate_pct: number;
  parsed_skus: number;
  total_raw_skus: number;
  storage_compression_ratio: number;
}

export interface StorageStats {
  timestamp: string;
  json_bytes: number;
  parquet_bytes: number;
  compression_ratio: number;
  archive_format: string;
  parquet_path?: string;
  json_path?: string;
  total_archived_rows?: number;
}

export interface LiveVolatilityItem {
  provider: string;
  region: string;
  region_label: string;
  instance_type: string;
  vcpu: number;
  ram_gb: number;
  on_demand_price: number;
  spot_price: number;
  prev_spot_price: number;
  delta_pct: number;
  normalized_compute_cost: number;
  spot_volatility: number;
  volatility_trend: "rising" | "falling" | "stable";
  risk_level: "Low" | "Moderate" | "Elevated";
  eviction_prob_hourly_pct: number;
  history: number[];
}

export interface LiveVolatilitySnapshot {
  tick_count: number;
  updated_at_ist: string;
  region_scope: RegionScope;
  summary: {
    sku_count: number;
    avg_volatility: number;
    lowest_volatility_sku: string | null;
    lowest_volatility_value: number;
    highest_volatility_sku: string | null;
    highest_volatility_value: number;
    elevated_risk_count: number;
  };
  items: LiveVolatilityItem[];
}

export interface OptimizeResponse {
  workload: {
    providers: string[];
    vcpus: number;
    ram_gb: number;
    max_sla_breach_pct: number;
    downtime_limit_hours: number;
    n_simulations: number;
    region_scope: RegionScope;
    usd_to_inr: number;
    min_gpu_vram_gb?: number;
    include_gst?: boolean;
    discount_pct?: number;
  };
  metrics: OptimizeMetrics;
  storage_stats: StorageStats;
  top_recommendation: RankedConfiguration | null;
  ranked_configurations: RankedConfiguration[];
  pivot_table_text: string;
  resources: ResourceSeries[];
}
