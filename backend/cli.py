#!/usr/bin/env python3
"""CLI entrypoint matching the original spot_cost_optimizer_cli.py output with India-region support."""

import argparse
import sys

import pandas as pd

from app.optimizer import run_optimization_pipeline


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Project 15: Cloud Instance Pricing & Spot-Interruption Cost Optimizer CLI"
    )
    parser.add_argument("--providers", nargs="+", default=["aws", "azure", "gcp"])
    parser.add_argument("--vcpus", type=int, default=64)
    parser.add_argument("--ram", type=float, default=256.0)
    parser.add_argument("--max-sla-breach", type=float, default=1.0)
    parser.add_argument("--downtime-limit", type=float, default=1.5)
    parser.add_argument("--region-scope", choices=["india", "all"], default="india")
    parser.add_argument("--archive-dir", type=str, default="./cloud_pricing_archive")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    result = run_optimization_pipeline(
        providers=args.providers,
        target_vcpus=args.vcpus,
        target_ram_gb=args.ram,
        max_sla_breach_pct=args.max_sla_breach,
        downtime_limit_hours=args.downtime_limit,
        region_scope=args.region_scope,
        archive_dir=args.archive_dir,
    )

    top_rec = result["top_recommendation"]
    if not top_rec:
        print("[!] No instance configuration met the strict SLA breach constraint. Try relaxing --max-sla-breach.")
        sys.exit(1)

    metrics = result["metrics"]
    storage = result["storage_stats"]

    print("\n" + "=" * 78)
    print(" PROJECT 15: INDIA CLOUD SPOT PRICING & SLA COST OPTIMIZER")
    print("=" * 78)
    print(
        f"\n[1] WORKLOAD TARGET: {args.vcpus} vCPUs | {args.ram} GB RAM | "
        f"Max SLA Breach: {args.max_sla_breach}% | Scope: {args.region_scope.upper()}"
    )
    print(f"[2] ARCHIVE SAVED  : {storage.get('parquet_path')} (Compression Ratio: {metrics['storage_compression_ratio']}x)")
    print("\n[3] MULTI-INDEX PROVIDER-REGION RANKING (PANDAS PIVOT TABLE):")
    print("-" * 78)
    pd.set_option("display.max_columns", None)
    pd.set_option("display.width", 1000)
    print(result["pivot_table_text"])
    print("\n[4] RECOMMENDED OPTIMAL CLUSTER MIX & 6 CORE EVALUATION METRICS:")
    print("-" * 78)
    print(f"  * Optimal Selection          : {top_rec['Provider']} ({top_rec['Region_Label']}) -> {top_rec['Instance_Type']}")
    print(f"  * Cluster Topology           : {top_rec['Spot_Nodes']} Spot + {top_rec['OD_Nodes']} On-Demand ({top_rec['Total_Nodes']} total nodes)")
    print(f"  * Hourly Spend               : ${top_rec['Optimized_Hourly($)']}/hr (vs ${top_rec['Pure_OD_Hourly($)']}/hr Pure On-Demand)")
    print(f"  1. Total Cost Reduction (%)  : {metrics['total_cost_reduction_pct']}% (Target: 40%-70%)")
    print(f"  2. Normalized Compute Cost   : ${metrics['normalized_compute_cost']} per compute-unit/hr")
    print(f"  3. Spot Interruption Vol.    : {metrics['spot_volatility']} (StdDev of hourly spot deltas)")
    print(f"  4. SLA Breach Probability    : {metrics['sla_breach_prob_pct']}% (across 10,000 Monte Carlo runs)")
    print(f"  5. Schema Normalization Rate : {metrics['schema_normalization_rate_pct']}% ({metrics['parsed_skus']}/{metrics['total_raw_skus']} SKUs parsed)")
    print(f"  6. Storage Compression Ratio : {metrics['storage_compression_ratio']}x (JSON {storage['json_bytes']}B -> Parquet {storage['parquet_bytes']}B)")
    print("=" * 78 + "\n")


if __name__ == "__main__":
    main()
