# Deploying Workforce Compass

Workforce Compass deploys cleanly with the FastAPI backend on **Render** and the Next.js frontend on **Vercel**. Local Ollama runs on the presenter's machine; on hosted deployments (`AI_ENABLED=false`), the backend serves deterministic Rules mode with identical metrics, citations, and PDF exports.

---

## 1. Push to GitHub

Commit and push the repository (`workforce-compass/`) to GitHub. Note: `backend/data/employees.csv`, `department_plans.json`, and `monthly_history.csv` are auto-generated on startup if missing, and `budget_assumptions.json` is committed in `backend/data/`.

---

## 2. Backend on Render

1. In Render, click **New + -> Blueprint** (uses [`render.yaml`](./render.yaml)) or **New + -> Web Service** with:
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1`
   - **Health Check Path:** `/api/health`
2. Configure environment variables:
   - `PYTHON_VERSION=3.12.8` (also pinned in `backend/.python-version`)
   - `AI_ENABLED=false`
   - `OLLAMA_MODEL=qwen3.5:4b`
   - `OLLAMA_TIMEOUT_SECONDS=30`
   - `FRONTEND_ORIGINS=https://<your-vercel-app>.vercel.app` (comma-separated if multiple; `http://127.0.0.1:3000` and `http://localhost:3000` are always allowed)

---

## 3. Frontend on Vercel

1. In Vercel, import the GitHub repo and set **Root Directory** to `frontend`.
2. Add the environment variable:
   - `NEXT_PUBLIC_API_URL=https://<your-render-service>.onrender.com` (no trailing slash)
3. Deploy. (**Important:** If you add or change `NEXT_PUBLIC_API_URL` after the first deploy, trigger a **Redeploy** in Vercel because `NEXT_PUBLIC_*` variables are inlined at build time.)
4. Copy the live Vercel URL into Render's `FRONTEND_ORIGINS` environment variable and save (Render auto-restarts with the updated CORS origin).

---

## 4. Operational Tips

- **Keep-warm tip:** Render's free tier spins down after 15 minutes of inactivity. Open the live URL ~60 seconds before a demo (or ping `/api/health`); while waking, the UI displays `"Waking up the server, this can take up to a minute"` and retries automatically every 5 seconds.
- **Reset-state tip:** Review flags and the audit trail live in backend memory (`--workers 1`). Before a presentation, click **Reset demo state** on the **Review & Validation** tab to restore all 6 initial flags and the baseline audit log.

---

## 5. Post-Deploy Checklist

- [ ] `GET https://<render-url>/api/health` returns `status: "ok"`, `ai_enabled: false`, `ai_status: "disabled"`.
- [ ] Sidebar shows **Local AI** toggle disabled/off with `"Offline, Rules mode"`.
- [ ] Dashboard loads for all 3 roles (`CEO`, `Eng Head`, `HR Reviewer`) with `ENG_DEPT_HEAD` strictly scoped to Engineering.
- [ ] **Ask Workforce Compass** shows the hosted Rules-mode note and answers `"Why is Engineering marked red?"` in <1s with citations.
- [ ] **Budget & Plan** renders KPIs, department table, and live scenario calculator.
- [ ] **Download plan PDF** downloads `workforce_plan_<ROLE>_<YYYY-MM-DD>.pdf` (3 pages, `Content-Disposition` exposed).
