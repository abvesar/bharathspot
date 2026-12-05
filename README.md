# BharatSpot FinOps (`bharathspot`)

India-first **Multi-Cloud Spot Instance Pricing & SLA Cost Optimizer** built with FastAPI, NumPy/Pandas, PyArrow, and React + TypeScript + Vite.

## Key Capabilities

- **India Cloud Regions First**: Evaluates AWS (`ap-south-1` Mumbai, `ap-south-2` Hyderabad), Azure (`centralindia` Pune, `southindia` Chennai), and GCP (`asia-south1` Mumbai, `asia-south2` Delhi NCR), with an optional toggle for US benchmark regions.
- **INR (`₹`) & India FinOps Controls**: `en-IN` lakh/thousand currency formatting, configurable USD→INR FX rate, **18% India GST (SAC 998315)** toggle, **EDP / CUD enterprise discount (%)**, and **Min GPU VRAM** filtering.
- **10,000-Run Monte Carlo SLA Engine**: Simulates 30-day (`720h`) spot eviction risk across Spot + On-Demand cluster mixes and ranks configurations via a Pandas multi-index pivot.
- **Live Spot Price Volatility Telemetry**: Real-time Server-Sent Events (`/api/volatility/stream`) with rolling 48-tick sparklines, risk classification (`Low` / `Moderate` / `Elevated`), and one-click optimizer sync.
- **Automated Archival**: Writes raw JSON and Snappy-compressed Parquet snapshots (`PricingArchiveManager`).
- **Overnight Soak & Fuzz Runner**: `backend/tests/soak_overnight.py` with live CLI telemetry and JSON reporting.

## Project Structure

```text
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI server, SSE stream & static SPA hosting
│   │   └── optimizer.py       # Scraper factory, SpecExtractor, Parquet archiver, Monte Carlo & LiveVolatilityFeed
│   ├── tests/
│   │   ├── test_optimizer.py  # Pytest unit & API suite
│   │   └── soak_overnight.py  # Overnight fuzz/soak & live CLI telemetry runner
│   ├── cli.py                 # Standalone CLI entrypoint
│   ├── pyproject.toml
│   └── requirements.txt
├── frontend/
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   └── src/                   # React + TypeScript FinOps dashboard
├── scripts/
│   ├── start-app.ps1          # One-step setup & web server launcher
│   ├── run-cli.ps1            # One-step CLI runner
│   └── run-soak.ps1           # Overnight soak test launcher
├── Dockerfile                 # Multi-stage production container
├── .dockerignore
└── .env.example
```

## Quick Start

### Web App (Local)
```powershell
.\scripts\start-app.ps1
```
Open `http://127.0.0.1:8000`.

### CLI Mode
```powershell
.\scripts\run-cli.ps1
```

### Tests
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

### Docker
```bash
docker build -t bharathspot .
docker run -p 8000:8000 bharathspot
```
