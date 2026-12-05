"""FastAPI backend for the India-first Cloud Instance Pricing & Spot-Interruption Cost Optimizer."""

import asyncio
import json
import os
from pathlib import Path
from typing import List, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .optimizer import (
    DEFAULT_USD_TO_INR,
    GLOBAL_PROVIDER_REGIONS,
    INDIA_PROVIDER_REGIONS,
    LIVE_VOLATILITY_FEED,
    REGION_LABELS,
    CloudScraperFactory,
    PricingArchiveManager,
    run_optimization_pipeline,
)

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_ARCHIVE_DIR = os.getenv("ARCHIVE_DIR", str(BASE_DIR / "cloud_pricing_archive"))
FRONTEND_DIST_DIR = BASE_DIR.parent / "frontend" / "dist"
ALLOW_PUBLIC_ARCHIVE = os.getenv("ALLOW_PUBLIC_ARCHIVE", "true").strip().lower() == "true"
MAX_SIMULATIONS = int(os.getenv("MAX_SIMULATIONS", "25000"))
MAX_SSE_EVENTS = int(os.getenv("MAX_SSE_EVENTS", "600"))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
    ).split(",")
    if origin.strip()
]


class OptimizeRequest(BaseModel):
    providers: List[str] = Field(default_factory=lambda: ["aws", "azure", "gcp"], min_length=1)
    vcpus: int = Field(default=64, ge=1, le=4096)
    ram_gb: float = Field(default=256.0, ge=1.0, le=32768.0)
    max_sla_breach_pct: float = Field(default=1.0, ge=0.0, le=100.0)
    downtime_limit_hours: float = Field(default=1.5, ge=0.1, le=720.0)
    n_simulations: int = Field(default=10_000, ge=100, le=50_000)
    region_scope: Literal["india", "all"] = "india"
    usd_to_inr: float = Field(default=DEFAULT_USD_TO_INR, ge=50.0, le=200.0)
    use_live_feed: bool = False
    min_gpu_vram_gb: float = Field(default=0.0, ge=0.0, le=1024.0)
    include_gst: bool = False
    discount_pct: float = Field(default=0.0, ge=0.0, le=60.0)
    save_archive: bool = True


app = FastAPI(
    title="BharatSpot FinOps Optimizer API",
    description="India-first multi-cloud spot pricing normalizer, live volatility stream & 10,000-run Monte Carlo SLA optimizer.",
    version="1.3.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "allow_public_archive": ALLOW_PUBLIC_ARCHIVE,
        "max_simulations": MAX_SIMULATIONS,
    }


@app.get("/api/providers")
def list_providers():
    return {
        "default_usd_to_inr": DEFAULT_USD_TO_INR,
        "region_labels": REGION_LABELS,
        "providers": [
            {
                "id": p,
                "label": p.upper() if p != "azure" else "Azure",
                "india_regions": INDIA_PROVIDER_REGIONS.get(p, []),
                "all_regions": GLOBAL_PROVIDER_REGIONS.get(p, []),
            }
            for p in CloudScraperFactory.supported_providers()
        ],
    }


@app.post("/api/optimize")
def optimize_cluster(payload: OptimizeRequest):
    supported = set(CloudScraperFactory.supported_providers())
    invalid = [p for p in payload.providers if p.strip().lower() not in supported]
    if invalid:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported provider(s): {invalid}. Choose from {sorted(supported)}.",
        )

    capped_sims = min(payload.n_simulations, MAX_SIMULATIONS)
    should_save = payload.save_archive and ALLOW_PUBLIC_ARCHIVE

    return run_optimization_pipeline(
        providers=payload.providers,
        target_vcpus=payload.vcpus,
        target_ram_gb=payload.ram_gb,
        max_sla_breach_pct=payload.max_sla_breach_pct,
        downtime_limit_hours=payload.downtime_limit_hours,
        archive_dir=DEFAULT_ARCHIVE_DIR,
        n_simulations=capped_sims,
        region_scope=payload.region_scope,
        usd_to_inr=payload.usd_to_inr,
        use_live_feed=payload.use_live_feed,
        min_gpu_vram_gb=payload.min_gpu_vram_gb,
        include_gst=payload.include_gst,
        discount_pct=payload.discount_pct,
        save_archive=should_save,
    )


@app.get("/api/volatility/live")
def get_live_volatility(
    providers: str = Query(default="aws,azure,gcp"),
    region_scope: Literal["india", "all"] = Query(default="india"),
    advance: bool = Query(default=True),
    shock: float = Query(default=1.0, ge=0.2, le=5.0),
):
    provider_list = [p.strip().lower() for p in providers.split(",") if p.strip()]
    return LIVE_VOLATILITY_FEED.snapshot(
        providers=provider_list,
        region_scope=region_scope,
        advance=advance,
        shock_multiplier=shock,
    )


@app.get("/api/volatility/stream")
async def stream_live_volatility(
    providers: str = Query(default="aws,azure,gcp"),
    region_scope: Literal["india", "all"] = Query(default="india"),
    interval_sec: float = Query(default=3.0, ge=1.0, le=30.0),
    shock: float = Query(default=1.0, ge=0.2, le=5.0),
):
    provider_list = [p.strip().lower() for p in providers.split(",") if p.strip()]

    async def event_generator():
        sent = 0
        try:
            while sent < MAX_SSE_EVENTS:
                payload = LIVE_VOLATILITY_FEED.snapshot(
                    providers=provider_list,
                    region_scope=region_scope,
                    advance=True,
                    shock_multiplier=shock,
                )
                yield f"data: {json.dumps(payload)}\n\n"
                sent += 1
                await asyncio.sleep(interval_sec)
        except asyncio.CancelledError:
            return

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/snapshots")
def get_latest_snapshots():
    archive_mgr = PricingArchiveManager(archive_dir=DEFAULT_ARCHIVE_DIR)
    return archive_mgr.read_latest_snapshot()


if FRONTEND_DIST_DIR.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST_DIR), html=True), name="frontend")
