# OpsBrain — High-Level Design

## 1. System Overview

OpsBrain is an AI-powered e-commerce operations intelligence platform. Users ask business questions in natural language, and a multi-agent LLM system analyzes live data across sales, inventory, marketing, and support domains — then proposes or executes operational actions via human-in-the-loop (HITL) approval.

## 2. Architecture Diagram

```
┌─────────────────────────────────────────────────────────┐
│                        User                              │
│  (Browser / CLI)                                         │
└──────────┬──────────────┬──────────────────┬─────────────┘
           │  HTTP/SSE    │  CSV export      │
           ▼              ▼                  ▼
┌─────────────────────────────────────────────────────────┐
│                   Frontend (React + Vite)                │
│  Chat UI │ Trace Panel │ Action Cards │ Dark Mode        │
│  Session Mgt │ File Attachments │ Charts                 │
└────────────────────────┬────────────────────────────────┘
           │  POST /api/chat (SSE stream)
           │  POST /api/action
           │  GET  /api/export/csv
           │  GET  /api/status
           ▼
┌─────────────────────────────────────────────────────────┐
│                Backend (FastAPI + Uvicorn)               │
│  SSE Streaming │ Auth │ Langfuse Tracing │ LangGraph     │
└────────────────────────┬────────────────────────────────┘
           │  LangGraph Runtime
           ▼
┌─────────────────────────────────────────────────────────┐
│              Agent System (LangGraph)                    │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐               │
│  │Supervisor│→ │  Domain  │→ │Reflection│               │
│  │ (Router) │  │ Agents   │  │(Synth.)  │               │
│  └──────────┘  └──────────┘  └──────────┘               │
│       │  Sales │ Inventory │ Marketing │ Support │ Memory│
└────────────────────────┬────────────────────────────────┘
           │  Tools
           ▼
┌──────────────┐  ┌──────────────┐  ┌───────────────────┐
│  SQLite DB   │  │  ChromaDB    │  │ LLM (Azure OpenAI)│
│  ecommerce   │  │  Policies +  │  │  via DIAL proxy   │
│  (read/write)│  │  Incidents   │  │                   │
└──────────────┘  └──────────────┘  └───────────────────┘
```

## 3. Technology Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | React + TypeScript | 19.x |
| Build | Vite | 6.x |
| Styling | Tailwind CSS + inline CSS variables | 4.x |
| Backend | Python + FastAPI | 3.12 / 0.115+ |
| Agent Framework | LangGraph (LangChain) | 0.3+ |
| LLM | Azure OpenAI (GPT-4o) via DIAL proxy | — |
| Database | SQLite | — |
| Vector Store | ChromaDB | — |
| Tracing | LangSmith / Langfuse | — |
| Container | Docker + docker-compose | — |
| Server | Uvicorn (backend) / Nginx (frontend) | — |

## 4. Component Responsibilities

### 4.1 Frontend (`frontend/`)
- **`App.tsx`** — Root layout: sidebar + main chat area + input bar
- **`useChat` hook** — Manages SSE stream from `/api/chat`, message state, session persistence (localStorage), HITL action approval/rejection
- **`components/`** — `Sidebar`, `InputArea`, `MessageBubble`, `ActionCard`, `TracePanel`
- **`theme.ts`** — Light/dark design tokens consumed by all inline styles

### 4.2 Backend (`backend/main.py`)
- **`GET /api/status`** — Live DB snapshot (inventory, campaigns, support, sales metrics)
- **`POST /api/chat`** — SSE-streamed chat: accepts `{message, thread_id}`, streams LangGraph events as `data:` lines
- **`POST /api/action`** — HITL approval/rejection endpoint; clears pending actions and resumes agent execution
- **`GET /api/export/csv`** — Exports a thread's message history as CSV
- **`verify_api_key`** — Optional X-API-Key guard on write endpoints

### 4.3 Agent System (`backend/agents/`)

#### Supervisor (`supervisor.py`)
- Routes user messages to the correct specialist agent via LLM classification
- Detects cross-domain queries via regex + LLM fallback
- Manages multi-domain synthesis mode (routes sequentially to Sales → Inventory → Marketing → Support → Reflection)

#### Domain Agents (`nodes.py`)
- Created via `create_agent_node()` factory; each binds domain-specific tools + system prompt
- **SalesAgent**: revenue/sales analysis with mandatory multi-query protocol
- **InventoryAgent**: stock levels, restock urgency, revenue-at-risk quantification
- **MarketingAgent**: campaign ROAS/ROI, channel performance, budget waste detection
- **SupportAgent**: ticket classification, policy-based decisions, root-cause pattern detection
- **MemoryAgent**: historical incident search, playbook adaptation

#### Reflection Agent (`reflection.py`)
- Synthesizes findings from multiple domain agents into a cohesive cross-domain analysis
- Triggered only when `requires_synthesis=True` and all domain agents have responded

#### Graph (`graph.py`)
- StateGraph with START → Supervisor → [Specialist Agents] → Supervisor (loop) → END
- MemorySaver checkpointer for thread-persistent state

#### Tools (`tools.py`)
| Tool | Function |
|------|----------|
| `query_sqlite_tool` | Execute SQL queries against ecommerce.db |
| `search_policies_tool` | Semantic search over store policies in ChromaDB |
| `search_past_incidents_tool` | Semantic search over historical incidents |
| `store_incident_tool` | Save resolved incidents into ChromaDB |
| `propose_action_tool` | Request human approval for an action (HITL) |
| `execute_action_tool` | Execute approved actions (restock / pause_campaign / close_ticket) |

### 4.4 Database (`setup_db.py`)

**SQLite tables:**
- `daily_sales(date, revenue, orders)` — Store-level daily totals
- `product_sales(date, product_id, revenue, units_sold)` — Per-product daily breakdown
- `inventory(product_id, name, stock, reorder_point, unit_cost, status)` — Stock tracking
- `marketing_campaigns(campaign_id, name, status, spend, revenue, start_date, target_product_id, channel)` — Campaign tracking
- `support_tickets(ticket_id, text, status, category, priority, date)` — Customer support

**ChromaDB collections:**
- `store_policies` — 5 policy documents (moderation, refunds, restock, advertising, customer communication)
- `past_incidents` — 3 historical incidents with metadata

## 5. Key Data Flows

### 5.1 Chat Flow
1. User types message → `POST /api/chat` → LangGraph `astream()` (stream_mode="updates")
2. Backend iterates over graph events: emits `data:` SSE lines for messages, steps, pending actions
3. Frontend parses SSE, updates UI in real-time (message content, trace panel, action cards)
4. Final `data: [DONE]` terminates the stream

### 5.2 Cross-Domain Root-Cause Flow
1. Supervisor detects cross-domain query (regex or LLM fallback)
2. Sets `requires_synthesis=True`; routes to first domain agent in sequence (Sales → Inventory → Marketing → Support)
3. After each agent responds, supervisor routes to the next unconsulted agent
4. After all domain agents respond → routes to ReflectionAgent
5. ReflectionAgent synthesizes all findings → Supervisor routes to END

### 5.3 HITL Approval Flow
1. Agent calls `propose_action_tool` → action added to `pending_actions` in state
2. Frontend renders `ActionCard` with Approve/Reject buttons + optional feedback
3. User clicks Approve/Reject → `POST /api/action` → state updated, `pending_actions` cleared
4. Approval message re-sent to agent → agent calls `execute_action_tool` then `store_incident_tool`

## 6. Deployment

- **Docker Compose** (`docker-compose.yml`) with two services:
  - `backend`: FastAPI on port 8000, SQLite + ChromaDB volumes
  - `frontend`: Nginx-served SPA on port 3000
- Frontend proxy: Vite dev server proxies `/api/*` to backend during development
- Healthcheck: Backend exposes `/docs` endpoint for Docker health checks
