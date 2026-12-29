# AgentShield AI

> **Your AI workspace. Your agents. Your security.**

AgentShield AI is an autonomous AI agent development and execution platform with an independent, integrated security intelligence and enforcement system.

## Stack
- **Backend:** Node.js 22, Express, MySQL 8.0, Sequelize, Zod, JWT, AES-256-GCM
- **Frontend:** React 18, Vite, Tailwind CSS, Monaco Editor, Lucide Icons
- **ML Service (optional):** Python 3, FastAPI, Scikit-learn (TF-IDF + LogisticRegression prompt classifier, IsolationForest behavior detector)
- **External Agent SDKs:** `sdk/node/agentshield-sdk.js` and `sdk/python/agentshield_sdk.py`

## Quick Start

### 1. Configure Backend (`server/.env`)
```powershell
Copy-Item server\.env.example server\.env
```
Edit `server/.env` with your local MySQL credentials (`DB_USER`, `DB_PASSWORD`, `DB_NAME=agentshield_ai`).

### 2. Sync Database, Seed & Start Backend
```powershell
cd server
npm install
node src/database/sync.js
npm run dev
```
API runs at `http://localhost:5000/api/v1`.

### 3. Start Frontend
```powershell
cd frontend
npm install
npm run dev
```
UI runs at `http://localhost:5173`.

### 4. Optional Python ML Service
```powershell
cd ml-services
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8000
```
If the ML service is offline, AgentShield's deterministic rule and statistical engines remain fully active.

### 5. Run Tests
```powershell
cd server
npm test
```

### 6. Try the MVP Demo Project
Register `demo-project/` in **Projects**, open **Home**, select **Coding Agent** and **demo-project**, and ask:
> "Analyze my project and fix the authentication bug."

Every file read, write, diff, sandboxed test run, and blocked unauthorized operation is enforced and logged server-side.
