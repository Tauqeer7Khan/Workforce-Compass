# Workforce Compass

Exploratory executive workforce intelligence prototype covering department health (`Green / Amber / Red`), 6–12 month hiring-gap forecasting, data-quality validation with an audit trail, role-based access control (`CEO`, `ENG_DEPT_HEAD`, `HR_REVIEWER`), and a grounded local Ollama assistant (`qwen3.5:4b` with automatic deterministic fallback).

## Setup

### Backend
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python seed_data.py
```

### Frontend
```bash
cd frontend
npm install
```

## Running

Start both backend (`127.0.0.1:8000`) and frontend (`127.0.0.1:3000`):

```bash
# Development mode
./start.sh

# Production mode (builds Next.js and serves without dev overlay)
./start.sh prod
```

## Environment Variables

**`backend/.env`:**
- `OLLAMA_BASE_URL=http://localhost:11434`
- `OLLAMA_MODEL=qwen3.5:4b`
- `OLLAMA_TIMEOUT_SECONDS=30`
- `FRONTEND_ORIGIN=http://127.0.0.1:3000`

**`frontend/.env.local`:**
- `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000`

## 4-Question Demo Script

1. **Command Centre (`CEO`):** Open `Ask Workforce Compass` and ask: `"Why is Engineering marked red?"`
2. **Workforce Forecast (`CEO`):** Ask: `"Which department needs hiring first?"`
3. **Quarterly Delta (`CEO`):** Ask: `"What changed compared with last quarter?"`
4. **RBAC Enforcement (`ENG_DEPT_HEAD`):** Switch the sidebar role to `Eng Head`, open `Ask Workforce Compass`, and ask: `"How is Sales performing?"`

## Disclaimer

Illustrative synthetic data (`seed=42`). Exploratory prototype — not a live Empulz capability. Strictly department-level analytics and department-level cost planning only; excludes L&D, Payroll processing, individual compensation, Recruitment ATS execution, Vendor Management, and Employee Self-Service.
