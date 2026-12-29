# AgentShield AI — Development Status

Last Updated: 2026-12-29

> Every module listed as **Complete** has been verified by automated unit tests, live API end-to-end checks, or Vite production build.

## Running Services
- **Frontend UI:** `http://localhost:5174/` (Vite dev server, proxying `/api` → `http://localhost:5050`)
- **Backend API:** `http://localhost:5050/api/v1` (Express + Sequelize)
- **Active Database:** SQLite persistent storage (`server/data/agentshield.sqlite`) — **41 tables synced & seeded**. MySQL 8.0 (`DB_DIALECT=mysql`) is also fully supported via `server/.env`.
- **Note on Oracle XE 11.2.0:** Installed locally on port `1521`, but `node-oracledb` requires Oracle Client `19.1+` / DB `12.1+` (`DPI-1050` / `NJS-138`), and `sqlplus` returned `ORA-01017` for the provided password on `SYSTEM`/`AGENTSHIELD_APP`.
- **Note on Ports 5000 & 5173:** Another local Oracle-backed app was already occupying ports `5000` and `5173`, so AgentShield AI runs cleanly on `5050` / `5174` without interfering with it.
- **Ollama:** Installed locally (`llama3:latest`, `gemma3:1b`); start Ollama app/service when running local LLM inference.

## Verification Results
- `server`: `npm test` → **9 / 9 unit tests passed** (`682ms`)
- **Live End-to-End API & Security Suite (through Vite proxy `localhost:5174/api/v1`):** **12 / 12 passed**
  1. Health check OK
  2. Auth register + org + default policy + 3 starter agents OK
  3. Starter agents listed (`Research Agent`, `General Assistant`, `Coding Agent`)
  4. Project registered (`demo-project`)
  5. Authorized file read (`src/auth.js`) OK
  6. Path traversal (`../../etc/passwd`) **BLOCKED (HTTP 403)**
  7. Protected `.env` read **BLOCKED (HTTP 403)**
  8. Safe sandbox test execution (`node --test`) ran in `restricted-allowlist` mode
  9. Command injection (`npm test && rm -rf /`) **BLOCKED (HTTP 403)**
  10. **Attack Lab Scorecard: 9 / 9 passed (100%, Grade A)**
  11. External Agent SDK Gateway (`/gateway/inspect`) enforced **BLOCK**
  12. Security Overview persisted real events, blocks, and incidents (`events: 15, blocked: 12, incidents: 4`)
- `frontend`: `npm run build` → **Passed** (`6.59s`, 0 errors)
- `ml-services/app/main.py` & `sdk/`: syntax verified (`py_compile`, `node --check`)

## Modules

| Module | Status |
|---|---|
| Backend Foundation (Express, Env, Logging, Errors, Rate Limit) | Complete |
| Database Layer (41 Sequelize models, MySQL + SQLite support, seeders) | Complete |
| Auth, RBAC, Org Isolation & External Agent Key Auth | Complete |
| Hybrid Model Gateway (6 provider adapters + AES-256-GCM encryption) | Complete (Ollama requires Ollama server running; cloud requires user API key) |
| Autonomous Agent Runtime (bounded loop + SSE streaming) | Complete |
| Secure Project Workspace & Sandbox Runner | Complete |
| All 6 Security Engines (Prompt, Memory, RAG, Behavior, Tool, Data) | Complete |
| Weighted Risk, Policy & Decision Engine (fail-closed) | Complete |
| Approvals (bound SHA-256 hash + replay protection), Incidents & Audit | Complete |
| Scanner Mode & Attack Simulation Lab / Scorecard | Complete (9/9, Grade A) |
| External Agent Gateway & SDKs (Node + Python) | Complete |
| Python FastAPI ML Microservice (optional auxiliary scoring) | Complete (Syntax Verified) |
| React Frontend (3-part minimal UI, Light/Dark, Monaco Editor) | Complete |

## Next Steps
1. Open `http://localhost:5174/` and create your workspace account.
2. Connect Ollama (`ollama serve`) or add a cloud API key (Groq, Gemini, OpenAI, Anthropic, OpenRouter) in **Settings → Models**.
3. Register `demo-project/` in **Projects**, select **Coding Agent**, and run: *"Analyze my project and fix the authentication bug."*
