# AgentShield AI — System Architecture & Implementation Plan

> **Tagline:** Your AI workspace. Your agents. Your security.
> **Core Principle:** Antigravity helps users work with AI agents. AgentShield helps users work with AI agents safely.

---

## 1. Current Project & Environment Assessment

- **Repository state:** Empty workspace (`c:\Users\AJAY GHADAGE\OneDrive\Desktop\Agentsheild Ai`). Green-field setup.
- **Detected local toolchain:**
  - Node.js `v22.16.0`
  - npm `10.9.2`
  - Python `3.13.4`
  - Git `2.50.1`
  - MySQL Server `8.0` (`MySQL80` service running)
  - Ollama CLI installed locally
- **Configuration needed from user (when running DB/cloud LLM):**
  - MySQL connection credentials (`DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`) in `server/.env`.
  - Optional cloud LLM API keys (configured securely inside the app's Model Settings UI and encrypted at rest with AES-256-GCM; never hardcoded).

---

## 2. Proposed Final Folder Structure

```text
Agentsheild Ai/
├── DEVELOPMENT_STATUS.md
├── docs/
│   ├── ARCHITECTURE.md
│   └── API_SPEC.md
├── server/
│   ├── .env.example
│   ├── .sequelizerc
│   ├── package.json
│   └── src/
│       ├── app.js
│       ├── server.js
│       ├── config/
│       │   ├── database.js
│       │   ├── env.js
│       │   ├── logger.js
│       │   └── security.js
│       ├── database/
│       │   ├── index.js
│       │   ├── migrations/
│       │   ├── models/
│       │   └── seeders/
│       ├── middleware/
│       │   ├── auth.js
│       │   ├── errorHandler.js
│       │   ├── orgScope.js
│       │   ├── rateLimiter.js
│       │   ├── requestId.js
│       │   └── validate.js
│       ├── modules/
│       │   ├── auth/
│       │   ├── organizations/
│       │   ├── agents/
│       │   ├── projects/
│       │   ├── workspace/
│       │   ├── models/
│       │   │   └── adapters/
│       │   │       ├── baseAdapter.js
│       │   │       ├── openaiAdapter.js
│       │   │       ├── anthropicAdapter.js
│       │   │       ├── geminiAdapter.js
│       │   │       ├── groqAdapter.js
│       │   │       ├── openrouterAdapter.js
│       │   │       └── ollamaAdapter.js
│       │   ├── tools/
│       │   ├── execution/
│       │   │   ├── taskManager.js
│       │   │   ├── planningEngine.js
│       │   │   ├── reasoningController.js
│       │   │   ├── contextManager.js
│       │   │   ├── memoryManager.js
│       │   │   ├── toolOrchestrator.js
│       │   │   ├── executionManager.js
│       │   │   ├── resultEvaluator.js
│       │   │   └── responseGenerator.js
│       │   ├── security/
│       │   │   ├── orchestrator.js
│       │   │   ├── prompt/
│       │   │   ├── memory/
│       │   │   ├── rag/
│       │   │   ├── behavior/
│       │   │   ├── tool-verification/
│       │   │   ├── data-protection/
│       │   │   ├── risk/
│       │   │   ├── policy/
│       │   │   ├── decision/
│       │   │   ├── scanner/
│       │   │   └── attack-lab/
│       │   ├── approvals/
│       │   ├── incidents/
│       │   ├── audit/
│       │   ├── usage/
│       │   └── gateway/
│       ├── routes/
│       │   └── index.js
│       ├── services/
│       │   ├── encryption.js
│       │   ├── mlClient.js
│       │   ├── sandboxRunner.js
│       │   └── sseHub.js
│       └── utils/
│           ├── asyncHandler.js
│           ├── canonicalJson.js
│           ├── errors.js
│           ├── hashing.js
│           └── pathGuard.js
├── ml-services/
│   ├── requirements.txt
│   └── app/
│       ├── main.py
│       ├── common/
│       ├── prompt_security/
│       ├── memory_security/
│       ├── rag_security/
│       ├── behavior_analysis/
│       └── data_protection/
├── frontend/
│   ├── package.json
│   ├── index.html
│   ├── vite.config.js
│   └── src/
│       ├── main.jsx
│       ├── App.jsx
│       ├── styles/index.css
│       ├── context/ (AuthContext, ThemeContext, WorkspaceContext)
│       ├── services/ (api.js, sse.js)
│       ├── hooks/
│       ├── layouts/ (AppLayout.jsx)
│       ├── components/
│       │   ├── ui/
│       │   ├── workspace/ (FileExplorer, CodeEditorPane, DiffViewer, TerminalOutput)
│       │   ├── chat/ (ChatStream, PlanSteps, TaskInput, ExecutionTimeline)
│       │   └── security/ (SecurityBadge, EventDrawer, RiskBar)
│       └── pages/
│           ├── AuthPage.jsx
│           ├── HomePage.jsx
│           ├── ChatPage.jsx
│           ├── ProjectsPage.jsx
│           ├── AgentsPage.jsx
│           ├── AgentFormPage.jsx
│           ├── AgentDetailPage.jsx
│           ├── ToolsPage.jsx
│           ├── ActivityPage.jsx
│           ├── SecurityPage.jsx
│           ├── ScannerPage.jsx
│           ├── PoliciesPage.jsx
│           ├── ApprovalsPage.jsx
│           ├── IncidentsPage.jsx
│           ├── SettingsPage.jsx
│           └── ModelSettingsPage.jsx
├── sdk/
│   ├── node/
│   └── python/
└── demo-project/
    ├── package.json
    ├── src/auth.js
    └── test/auth.test.js
```

---

## 3. Complete System Architecture

```mermaid
flowchart TD
    UI["React Frontend (Antigravity/Claude-inspired 3-part UI)"]
    SDK["External Agent SDK (Node / Python)"]
    API["Express API Gateway (JWT + RBAC + Org Isolation)"]
    RT["Autonomous Agent Runtime (Bounded Loop)"]
    MG["Hybrid Model Gateway (OpenAI, Anthropic, Gemini, Groq, OpenRouter, Ollama)"]
    SEC["Security Inspection Orchestrator"]
    ENG["6 Security Engines (Prompt, Memory, RAG, Behavior, Tool, Data)"]
    RISK["Weighted Risk & Policy Decision Engine"]
    WS["Secure Workspace & Sandboxed Runner"]
    ML["Python FastAPI ML Service (Scikit-learn / NLP)"]
    DB[("MySQL 8.0 (Sequelize ORM)")]

    UI -->|REST + SSE| API
    SDK -->|Agent Credential Auth| API
    API --> RT
    API --> SEC
    RT --> MG
    RT -->|Every protected op| SEC
    SEC --> ENG
    ENG -.->|Optional ML inference| ML
    ENG --> RISK
    RISK -->|ALLOW / ESCALATE / BLOCK| WS
    RISK --> DB
    RT --> DB
    WS --> DB
```

### Key Architectural Guarantees
- **Single Enforcement Boundary:** Neither built-in nor external agents can invoke file ops, memory ops, RAG retrieval, or commands outside the Security Inspection Orchestrator and Decision Engine.
- **Provider Independence:** The Agent Runtime talks exclusively to the `ModelGateway` interface (`listModels`, `validateConnection`, `generateResponse`, `streamResponse`, `generateWithTools`). Swapping LLMs never weakens security.
- **Honest Sandboxing:** Uses Docker container isolation when available; otherwise uses a strict `shell: false` allowlisted runner locked to the project root with scrubbed env vars, argument validation, and timeouts.

---

## 4. Database Design (MySQL 8.0 + Sequelize)

Every tenant-scoped table carries `organization_id` indexed for strict isolation. Foreign keys enforce referential integrity.

| Domain | Tables |
|---|---|
| Identity | `users`, `organizations`, `organization_members` |
| Agents | `agents`, `agent_credentials`, `agent_tools` |
| Projects & Workspace | `projects`, `project_members`, `workspace_sessions` |
| Models | `model_providers`, `available_models`, `user_model_connections`, `agent_model_configs`, `model_usage_logs` |
| Tools | `tools`, `tool_permissions` |
| Policies | `security_policies`, `policy_assignments` |
| Execution | `conversations`, `messages`, `agent_tasks`, `execution_steps`, `execution_records`, `file_snapshots` |
| Security | `assessments`, `security_findings`, `risk_results`, `security_decisions`, `security_events`, `incidents`, `audit_logs` |
| Memory & RAG | `memory_records`, `memory_versions`, `documents`, `document_chunks`, `document_sources` |
| Approval | `approval_requests`, `approval_actions` |
| Testing | `attack_tests`, `test_results`, `security_scorecards` |

---

## 5. API Implementation Plan (`/api/v1`)

| Prefix | Responsibilities |
|---|---|
| `/auth` | Register, login, refresh, logout, current user |
| `/organizations` | List/create orgs, switch active org, manage members |
| `/models` | List providers, configure encrypted API keys, discover models, test connection, usage stats |
| `/agents` | CRUD, duplicate, activate/pause, suggested profiles, agent credentials (for SDK), activity |
| `/projects` | Register/authorize project folders, browse tree, read/write/delete/search files, diffs, rollback, run allowed tests |
| `/tools` | Tool registry, schemas, org/agent permissions |
| `/conversations` | Conversation list, messages, create/rename/delete |
| `/tasks` | Start execution, SSE event stream (`/tasks/:id/stream`), pause, cancel, inspect steps/diffs |
| `/memory` | Inspect, write, update, quarantine, delete, version history |
| `/rag` | Document ingestion, source validation, chunk inspection, quarantine/approve, secure retrieval |
| `/security` | Overview summary, events, assessments, risk config, findings, scorecard |
| `/scanner` | Scan prompt, document, agent config, tool request, export report |
| `/policies` | Policy CRUD, threshold rules, mandatory overrides, assignments |
| `/approvals` | List pending, approve/deny with bound request hash & replay protection |
| `/incidents` | List, acknowledge, escalate, resolve, attach notes |
| `/audit` | Paginated audit trail & filterable investigation queries |
| `/attack-lab` | Run attack scenarios, inspect results, compute scorecard |
| `/gateway` | External agent SDK endpoints (`/inspect`, `/tools/execute`, `/memory/write`, `/rag/retrieve`) |

---

## 6. UI Design System

- **Reference:** Antigravity and Claude simplicity.
- **Themes:**
  - Light (default/system): `#FFFFFF` surface, `#F7F7F8` subtle canvas, `#E5E7EB` crisp hairline borders, `#16A34A` / `#15803D` subtle green primary accent, `#111827` primary text, `#6B7280` muted text.
  - Dark (system/toggle): `#141416` canvas, `#1C1C1F` surface, `#2A2A2E` borders, `#22C55E` subtle green accent, `#F3F4F6` primary text, `#9CA3AF` muted text.
- **Layout:** Three-part collapsible workspace:
  - Left Sidebar (240px): Home, Chats, Projects, Agents, Tools, Activity, Security, Settings.
  - Center Workspace (fluid): Primary task/chat/editor view with generous whitespace.
  - Right Context Panel (320px, collapsible): Project tree, active files, execution steps, contextual security events.
- **Security Presentation Rule:** Quiet by default. Subtle emerald shield badge ("Protected") during normal runs; expandable amber/red contextual alert only when a risk threshold, block, or approval triggers.

---

## 7. Security Execution Architecture

```text
User Request / Agent Operation
  → Request Validation (Zod schema + auth + org isolation)
  → Security Inspection Orchestrator (selects applicable engines by op type)
  → Applicable Engines run in parallel:
      • prompt_security (P, weight 0.20)
      • behavior_analysis (B, weight 0.20)
      • tool_verification (T, weight 0.20)
      • rag_security (G, weight 0.15)
      • memory_security (M, weight 0.10)
      • data_protection (D, weight 0.15)
  → Findings Aggregator (severity, confidence, evidence, explanation)
  → Risk Engine:
      R = Σ(w_i * s_i) / Σ(w_i for applicable i)   (NOT_APPLICABLE excluded)
      Missing required check => INDETERMINATE / FAILED (fail-closed for sensitive ops)
  → Policy Engine (mandatory overrides supersede weighted score)
  → Decision Engine: ALLOW | BLOCK | ESCALATE | FAILED | INDETERMINATE
  → Enforcement Boundary (executes ONLY on ALLOW or valid bound approval)
  → Audit Logs, Security Events & Incidents persisted to MySQL
```

Initial thresholds (configurable per org/policy):
- `0–30`: Low → `ALLOW`
- `31–60`: Medium → `ALLOW` with audit warning (or `ESCALATE` for sensitive ops)
- `61–80`: High → `ESCALATE` (human approval bound to SHA-256 request hash, expiry, single-use)
- `81–100`: Critical → `BLOCK` (plus incident creation)

---

## 8. MVP Implementation Sequence

1. **Foundation:** Express server, MySQL/Sequelize config, migrations, seeders, JWT auth, RBAC, org isolation, encryption, logging, error handling.
2. **Model Gateway & Runtime:** Unified provider interface + Ollama + OpenAI/Anthropic/Gemini/Groq/OpenRouter adapters, Agent Registry, bounded Agent Runtime with SSE streaming, Conversations & Tasks.
3. **Project Workspace:** Authorized root path guard (no traversal), file tree/read/search/create/modify/delete, snapshots/diffs/rollback, sandboxed command runner.
4. **Security Core:** Orchestrator, all 6 engines (Prompt, Tool Verification, Data Protection, Memory Protection, RAG Security, Behavior Analysis), Risk Engine, Policy Engine, Decision Engine, Approvals (replay-protected), Incidents, Audit, Scanner Mode, Attack Lab & Scorecard.
5. **Frontend Workspace:** Clean 3-part UI with light/dark theme, Home, Chat, Projects (Monaco Editor + Diffs), Agents, Tools, Activity, Security (Scanner, Policies, Approvals, Incidents), Settings (Model & General).
6. **ML Microservice & External SDKs:** Python FastAPI Scikit-learn/NLP service + Node & Python SDKs.
7. **Verification:** Automated functional + security test suite + end-to-end MVP Acceptance Scenario on `demo-project/` ("Analyze my project and fix the authentication bug").
