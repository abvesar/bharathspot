#!/usr/bin/env python3
"""
Overnight Soak, Fuzz & Live CLI Telemetry Runner for BharatSpot FinOps.

Exercises:
  1. Randomized parameter fuzzing against POST /api/optimize
  2. Live SSE stream & /api/volatility/live telemetry verification
  3. Isolated Parquet/JSON archive append + read-back integrity
  4. Process RSS memory & p50/p95/p99 latency tracking with live CLI output
"""

import argparse
import ctypes
from ctypes import wintypes
import json
import os
import random
import statistics
import sys
import tempfile
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List

import httpx
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from app.optimizer import AWSScraper, PricingArchiveManager  # noqa: E402

IST_TZ = timezone(timedelta(hours=5, minutes=30))


class PROCESS_MEMORY_COUNTERS(ctypes.Structure):
    _fields_ = [
        ("cb", ctypes.c_ulong),
        ("PageFaultCount", ctypes.c_ulong),
        ("PeakWorkingSetSize", ctypes.c_size_t),
        ("WorkingSetSize", ctypes.c_size_t),
        ("QuotaPeakPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPagedPoolUsage", ctypes.c_size_t),
        ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t),
        ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
        ("PagefileUsage", ctypes.c_size_t),
        ("PeakPagefileUsage", ctypes.c_size_t),
    ]


def get_rss_mb() -> float:
    """Return current process working set memory in MB on Windows (or 0.0 elsewhere)."""
    if os.name != "nt":
        return 0.0
    counters = PROCESS_MEMORY_COUNTERS()
    counters.cb = ctypes.sizeof(PROCESS_MEMORY_COUNTERS)
    kernel32 = ctypes.windll.kernel32
    kernel32.GetCurrentProcess.restype = wintypes.HANDLE
    kernel32.K32GetProcessMemoryInfo.argtypes = [
        wintypes.HANDLE,
        ctypes.POINTER(PROCESS_MEMORY_COUNTERS),
        wintypes.DWORD,
    ]
    kernel32.K32GetProcessMemoryInfo.restype = wintypes.BOOL
    handle = kernel32.GetCurrentProcess()
    if kernel32.K32GetProcessMemoryInfo(handle, ctypes.byref(counters), counters.cb):
        return round(counters.WorkingSetSize / (1024 * 1024), 2)
    return 0.0


def percentile(values: List[float], pct: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, int(round((pct / 100.0) * (len(ordered) - 1)))))
    return round(ordered[idx], 2)


def random_optimize_payload(rng: random.Random) -> Dict[str, Any]:
    all_provs = ["aws", "azure", "gcp"]
    prov_count = rng.randint(1, 3)
    providers = rng.sample(all_provs, k=prov_count)
    min_gpu = rng.choice([0.0, 0.0, 0.0, 16.0, 24.0])
    if min_gpu > 0 and "aws" not in providers:
        providers.append("aws")
    return {
        "providers": providers,
        "vcpus": rng.choice([8, 16, 32, 64, 128, 256]),
        "ram_gb": rng.choice([32.0, 64.0, 128.0, 256.0, 512.0, 1024.0]),
        "max_sla_breach_pct": rng.choice([0.5, 1.0, 2.5, 5.0, 10.0]),
        "downtime_limit_hours": rng.choice([1.0, 1.5, 2.5, 4.0]),
        "n_simulations": 2500,
        "region_scope": rng.choice(["india", "all"]),
        "usd_to_inr": rng.choice([83.5, 84.5, 85.2]),
        "use_live_feed": rng.choice([True, False]),
        "min_gpu_vram_gb": min_gpu,
        "include_gst": rng.choice([True, False]),
        "discount_pct": rng.choice([0.0, 5.0, 10.0, 20.0]),
        "save_archive": False,
    }


def validate_optimize_response(body: Dict[str, Any]) -> None:
    top = body.get("top_recommendation")
    if top is not None:
        if top["Pure_OD_Hourly($)"] < top["Optimized_Hourly($)"]:
            raise AssertionError("Pure OD cost was lower than Optimized cost")
        if top["SLA_Breach_Prob(%)"] > body["workload"]["max_sla_breach_pct"]:
            raise AssertionError("Returned top recommendation exceeded SLA breach cap")


def run_soak(
    base_url: str,
    duration_seconds: float,
    interval_seconds: float,
    report_path: Path,
    seed: int = 2026,
) -> int:
    rng = random.Random(seed)
    start_ts = time.monotonic()
    deadline = start_ts + duration_seconds
    next_report_at = start_ts

    latencies_ms: List[float] = []
    optimize_runs = 0
    live_ticks_polled = 0
    sse_frames_read = 0
    parquet_checks = 0
    failures: List[str] = []
    last_live_summary: Dict[str, Any] = {}
    last_parquet_bytes = 0

    with tempfile.TemporaryDirectory(prefix="bharatspot_soak_") as tmp_dir:
        archive_mgr = PricingArchiveManager(archive_dir=tmp_dir)
        sample_resources, _ = AWSScraper().get_normalized_resources("ap-south-1")

        print("=" * 94, flush=True)
        print(
            f" BHARATSPOT OVERNIGHT SOAK & LIVE CLI TELEMETRY | Target: {base_url} | "
            f"Duration: {duration_seconds:.0f}s",
            flush=True,
        )
        print("=" * 94, flush=True)
        print(
            "IST Time     | Elapsed | OptRuns | LiveTicks | SSEFrames | p50(ms) | p95(ms) | "
            "AvgVol(σ) | TopRisk | RSS(MB) | Errors",
            flush=True,
        )
        print("-" * 94, flush=True)

        with httpx.Client(base_url=base_url, timeout=15.0) as client:
            # Verify initial server health
            health = client.get("/api/health")
            health.raise_for_status()

            while time.monotonic() < deadline:
                # 1. Fuzz POST /api/optimize
                payload = random_optimize_payload(rng)
                t0 = time.perf_counter()
                try:
                    resp = client.post("/api/optimize", json=payload)
                    elapsed_ms = (time.perf_counter() - t0) * 1000.0
                    latencies_ms.append(elapsed_ms)
                    if resp.status_code != 200:
                        failures.append(f"HTTP {resp.status_code} on /api/optimize: {resp.text[:160]}")
                    else:
                        validate_optimize_response(resp.json())
                        optimize_runs += 1
                except Exception as exc:
                    failures.append(f"/api/optimize error: {exc}")

                # 2. Poll live volatility tick
                try:
                    live_resp = client.get(
                        "/api/volatility/live",
                        params={"providers": "aws,azure,gcp", "region_scope": "india", "advance": "true"},
                    )
                    live_resp.raise_for_status()
                    live_json = live_resp.json()
                    last_live_summary = live_json.get("summary", {})
                    live_ticks_polled += 1
                except Exception as exc:
                    failures.append(f"/api/volatility/live error: {exc}")

                # 3. Sample SSE stream frame periodically
                if (optimize_runs % 3) == 1:
                    try:
                        with client.stream(
                            "GET",
                            "/api/volatility/stream",
                            params={
                                "providers": "aws,azure,gcp",
                                "region_scope": "india",
                                "interval_sec": "1.0",
                            },
                            timeout=5.0,
                        ) as sse_resp:
                            sse_resp.raise_for_status()
                            for line in sse_resp.iter_lines():
                                if line.startswith("data: "):
                                    frame = json.loads(line[6:])
                                    last_live_summary = frame.get("summary", last_live_summary)
                                    sse_frames_read += 1
                                    break
                    except Exception as exc:
                        failures.append(f"/api/volatility/stream error: {exc}")

                # 4. Isolated Parquet archive append + read-back check
                if (optimize_runs % 5) == 1:
                    try:
                        stats = archive_mgr.save_snapshot(sample_resources)
                        df_read = pd.read_parquet(archive_mgr.parquet_path)
                        if df_read.empty:
                            raise AssertionError("Read empty Parquet dataframe")
                        last_parquet_bytes = int(stats["parquet_bytes"])
                        parquet_checks += 1
                    except Exception as exc:
                        failures.append(f"Parquet soak error: {exc}")

                now = time.monotonic()
                if now >= next_report_at or now >= deadline:
                    ist_now = datetime.now(IST_TZ).strftime("%H:%M:%S IST")
                    elapsed_s = int(now - start_ts)
                    p50 = percentile(latencies_ms, 50)
                    p95 = percentile(latencies_ms, 95)
                    avg_vol = last_live_summary.get("avg_volatility", 0.0)
                    elevated = last_live_summary.get("elevated_risk_count", 0)
                    rss_mb = get_rss_mb()
                    print(
                        f"{ist_now:12} | {elapsed_s:6}s | {optimize_runs:7} | {live_ticks_polled:9} | "
                        f"{sse_frames_read:9} | {p50:7.1f} | {p95:7.1f} | {avg_vol:9.5f} | "
                        f"{elevated:4} El | {rss_mb:7.1f} | {len(failures):6}",
                        flush=True,
                    )
                    next_report_at = now + interval_seconds

                time.sleep(min(0.4, max(0.05, deadline - time.monotonic())))

    summary = {
        "completed_at_ist": datetime.now(IST_TZ).isoformat(),
        "base_url": base_url,
        "duration_seconds": round(time.monotonic() - start_ts, 2),
        "optimize_runs": optimize_runs,
        "live_ticks_polled": live_ticks_polled,
        "sse_frames_read": sse_frames_read,
        "parquet_checks": parquet_checks,
        "last_parquet_bytes": last_parquet_bytes,
        "latency_ms": {
            "mean": round(statistics.mean(latencies_ms), 2) if latencies_ms else 0.0,
            "p50": percentile(latencies_ms, 50),
            "p95": percentile(latencies_ms, 95),
            "p99": percentile(latencies_ms, 99),
            "max": round(max(latencies_ms), 2) if latencies_ms else 0.0,
        },
        "final_rss_mb": get_rss_mb(),
        "last_live_summary": last_live_summary,
        "failure_count": len(failures),
        "failures": failures[:50],
    }

    report_path.parent.mkdir(parents=True, exist_ok=True)
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)

    print("=" * 94, flush=True)
    print(
        f" SOAK COMPLETE | OptRuns={optimize_runs} | LiveTicks={live_ticks_polled} | "
        f"SSE={sse_frames_read} | ParquetChecks={parquet_checks} | "
        f"p95={summary['latency_ms']['p95']}ms | Failures={len(failures)}",
        flush=True,
    )
    print(f" Report saved: {report_path}", flush=True)
    print("=" * 94, flush=True)
    return 1 if failures else 0


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Overnight soak test with live CLI telemetry")
    parser.add_argument("--base-url", default="http://127.0.0.1:8000", help="Target server base URL")
    parser.add_argument(
        "--duration-seconds",
        type=float,
        default=28800.0,
        help="Total soak duration in seconds (default: 28800 = 8 hours)",
    )
    parser.add_argument(
        "--interval-seconds",
        type=float,
        default=10.0,
        help="CLI telemetry print interval in seconds (default: 10)",
    )
    parser.add_argument(
        "--report-path",
        type=Path,
        default=Path(__file__).resolve().parent.parent / "cloud_pricing_archive" / "soak_report.json",
        help="Path for JSON summary report",
    )
    return parser.parse_args()


if __name__ == "__main__":
    args = parse_args()
    sys.exit(
        run_soak(
            base_url=args.base_url,
            duration_seconds=args.duration_seconds,
            interval_seconds=args.interval_seconds,
            report_path=args.report_path,
        )
    )
