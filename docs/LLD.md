# OpsBrain — Low-Level Design

## 1. Frontend Architecture

### 1.1 File Map

```
frontend/src/
├── App.tsx              # Root layout: sidebar + main + input
├── main.tsx             # React DOM entry point
├── index.css            # Tailwind + keyframe animations
├── App.css              # Prose overrides
├── theme.ts             # LIGHT / DARK design tokens
├── constants.ts         # AGENT_META, TOOL_META, LS keys, sidebar sizing
├── types.ts             # Message, PendingAction, StepEvent, ChatSession, AttachedFile
├── utils.ts             # Session persistence, date grouping, hast table parser
├── hooks/
│   └── useChat.ts       # SSE stream, message state, HITL, retry, edit, sessions
└── components/
    ├── Sidebar.tsx       # Session list, new chat, dark toggle, resize handle, export
    ├── InputArea.tsx     # Textarea, file attach, send button, suggestion cards
    ├── MessageBubble.tsx # User/assistant message, agent badges, action bar, trace card
    ├── ActionCard.tsx    # HITL approval/rejection card with feedback textarea
    ├── TracePanel.tsx    # LiveTrace (streaming) + TraceCard (completed) pipeline UI
    ├── SmartTable.tsx    # Markdown table → auto chart (bar/area/pie) or table view
    └── ui/               # shadcn base components (button, card, etc.)
```

### 1.2 useChat Hook

State:
| State | Type | Description |
|---|---|---|
| `messages` | `Message[]` | Chat history |
| `input` | `string` | Current textarea value |
| `threadId` | `string` | UUID for current thread |
| `pendingActions` | `PendingAction[]` | Actions awaiting human approval |
| `isTyping` | `boolean` | True during SSE stream |
| `feedback` | `Record<number, string>` | Feedback per action index |
| `sessions` | `ChatSession[]` | Persisted conversation list |
| `steps` | `StepEvent[]` | Live trace pipeline steps |
| `attachedFiles` | `AttachedFile[]` | Uploaded file attachments |
| `thumbs` | `Record<string, 'up'\|'down'\|null>` | Thumbs per message |
| `copiedId` | `string\|null` | ID of last copied message |

Key flows:
- **`streamChat(text)`**: POST to `/api/chat`, reads SSE via `ReadableStream`, parses `data:` lines for `message`, `step`, `action_required`, `error`, `[DONE]` events. Updates UI in real-time.
- **`handleAction(index, approved)`**: POST to `/api/action`, queues approval message if stream still active, or sends directly.
- **`retryMsg(id)`**: Finds the preceding user message, truncates state, creates new thread, re-streams.
- **`editUserMsg(msg)`**: Truncates to edited message, restores content in textarea.
- **Session persistence**: Auto-saves to `localStorage` (key `opsbrain_sessions`) on every `messages`/`pendingActions`/`steps` change.

### 1.3 Design Token System (`theme.ts`)

Two token sets (`LIGHT` / `DARK`) consumed via `ThemeContext` (React context). All components use inline `style={...}` with contextual `C` colors — zero CSS variable coupling. Key tokens:
- `brand`, `brandDark`, `brandLight` — brand accent (#d97757, rust orange)
- `bg`, `sidebarBg` — page and sidebar backgrounds
- `border`, `text`, `textSub`, `textMuted` — typography hierarchy
- `userBg`, `inputBg` — user message bubble and input container
- `hitlBg`, `hitlBdr` — HITL action card background/border
- `shadow`, `shadowMd` — box shadow strengths

### 1.4 Auto-Chart Rendering (`SmartTable.tsx`)

Markdown tables in AI responses are intercepted via a custom `ReactMarkdown` `components.table` override (`SmartTable`). The `parseHastTable()` utility extracts headers + rows from the HAST node. Column classification:
- If ≥60% of values parse as numbers → numeric column
- If header matches date patterns → time-series label
- **View toggle**: Chart (bar for non-temporal, area for time-series), Pie (if 1 numeric col + ≤20 rows), or raw Table

Uses recharts (`BarChart`, `AreaChart`, `PieChart`) with gradient fills, custom tooltips, and brand color palette.

---

## 2. Backend API

### 2.1 Endpoints

| Method | Path | Auth | Input | Output |
|--------|------|------|-------|--------|
| GET | `/api/status` | None | — | JSON with inventory/campaign/support/sales metrics |
| POST | `/api/chat` | None | `{message, thread_id}` | SSE stream of events |
| POST | `/api/action` | API key | `{action_index, thread_id, approved, feedback}` | `{status: "resumed"}` |
| GET | `/api/export/csv` | None | `?thread_id=...` | CSV file download |

### 2.2 SSE Event Format (`/api/chat`)

Each event is a `data:` line followed by `\n\n`:
```json
{"type":"step","agent":"Supervisor","tools":[],"next":"SalesAgent"}
{"type":"message","content":"...","sender":"SalesAgent"}
{"type":"action_required","action":"Restock 100 units...","reason":"...","agent":"InventoryAgent","action_index":0}
{"type":"error","content":"..."}
data: [DONE]
```

### 2.3 Auth (`verify_api_key`)

Reads `OPSBRAIN_API_KEY` from env. If set, `POST /api/action` requires matching `X-API-Key` header. If unset, auth is disabled (dev mode).

### 2.4 Langfuse Tracing

Optional: reads `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST` env vars. Returns `[CallbackHandler]` attached to the LangGraph config.

---

## 3. Agent System

### 3.1 Graph Structure (`graph.py`)

```
START → Supervisor → [Specialist Agent] → Supervisor → ... → END
```

- `StateGraph(AgentState)` with `MemorySaver` checkpointer
- All specialist agents route back to `Supervisor`
- `Supervisor` conditional edges: returns agent name string or `"END"`

### 3.2 AgentState (`state.py`)

```python
class AgentState(TypedDict):
    messages: Annotated[Sequence[Any], operator.add]       # Chat history
    next_agent: str                                         # Router output
    pending_actions: Annotated[List[Dict], merge_actions]   # HITL queue
    sender: str                                             # Last agent that spoke
    requires_synthesis: bool                                # Cross-domain flag
```

`pending_actions` uses a custom reducer `merge_actions`: appends new actions to existing list, or clears if `"CLEAR"` is sent.

### 3.3 Supervisor Node (`supervisor.py`)

**Routing logic** (evaluated in order):
1. **Multi-domain synthesis mode** (`requires_synthesis=True`): If ReflectionAgent has responded → END. Otherwise route to next unconsulted agent in `CROSS_DOMAIN_SEQUENCE = ["SalesAgent", "InventoryAgent", "MarketingAgent", "SupportAgent"]`. If all consulted → ReflectionAgent.
2. **Single-domain** (agent already responded this turn) → END.
3. **HITL guaranteed routing**: If user message matches `/\b(action approved|rejected)\b/i` → route back to `state["sender"]`.
4. **LLM classification**: Invokes GPT-4o with routing prompt listing all agents with domain descriptions. Returns agent name or END.
5. **Cross-domain detection** checked after routing: regex `CROSS_DOMAIN_RE` → sets `requires_synthesis=True`. Fallback: if query >40 chars and question-like, LLM classifier checks if multi-domain needed.
6. **Direct chat** (when routed to END with no prior AI response): LLM generates a direct greeting/capability response.

### 3.4 Agent Node Factory (`nodes.py`)

```python
def create_agent_node(agent_name, system_prompt, tools):
```

Each agent call:
1. Strips un-responded tool calls from history (converts to plain `AIMessage` to avoid API errors)
2. Enters a `while True` loop: invokes `llm_with_tools`, appends response
3. If no tool calls → sets `response.name = agent_name`, breaks
4. Routes each tool call to the correct function, collects `ToolMessage` results
5. If `propose_action_tool` was called → collects into `all_pending` list
6. Returns `{"messages": [...], "pending_actions": [...], "sender": agent_name}`

### 3.5 Tool Inventory (`tools.py`)

| Tool | Implementation | DB Effect |
|------|---------------|-----------|
| `query_sqlite_tool(query)` | `pd.read_sql_query()` → string | Read-only |
| `search_policies_tool(query)` | ChromaDB `collection.query()` → string | Read-only |
| `search_past_incidents_tool(query)` | ChromaDB query (top 3) → string | Read-only |
| `store_incident_tool(title, summary, resolution, outcome)` | ChromaDB `collection.add()` | Write to vector store |
| `propose_action_tool(action, reason, action_type, target_id, value)` | No-op, returns "Awaiting approval" | Read-only |
| `execute_action_tool(action_type, target_id, value)` | SQLite `UPDATE` | Write to SQLite |

`execute_action_tool` handles:
- **restock**: `UPDATE inventory SET stock += ?, status = 'In Stock'`
- **pause_campaign**: `UPDATE marketing_campaigns SET status = 'Paused'`
- **close_ticket**: `UPDATE support_tickets SET status = 'Closed'`

### 3.6 Reflection Agent (`reflection.py`)

Triggered after all domain agents have responded in cross-domain mode. Collects all AI messages from specialist agents since the last human message, builds a synthesis prompt using `REFLECTION_SYSTEM`, invokes LLM, returns synthesized analysis.

### 3.7 Agent System Prompts

Each specialist agent has a detailed multi-section system prompt enforcing:
- **Mandatory query protocol** — specific SQL queries to always run first
- **Analysis requirements** — calculated metrics to produce
- **Response structure** — section headings and table formats
- **Action execution protocol** — when/how to call `propose_action_tool` and `execute_action_tool`
- **Style rules** — bold numbers, emoji indicators, no follow-up questions

---

## 4. Database

### 4.1 SQLite Schema (`setup_db.py`)

```
daily_sales(date TEXT PK, revenue REAL, orders INTEGER)
product_sales(date TEXT, product_id TEXT, revenue REAL, units_sold INTEGER)  PK(date, product_id)
inventory(product_id TEXT PK, name TEXT, stock INTEGER, reorder_point INTEGER, unit_cost REAL, status TEXT)
marketing_campaigns(campaign_id TEXT PK, name TEXT, status TEXT, spend REAL, revenue REAL, start_date TEXT, target_product_id TEXT, channel TEXT)
support_tickets(ticket_id TEXT PK, text TEXT, status TEXT, category TEXT, priority TEXT, date TEXT)
```

Seed data designed for a root-cause demo:
- P001 "Premium Wireless Headphones" → OOS (stock=0), declining sales over last 8 days
- C001 "Summer Audio Sale" → Active but targets OOS product P001
- T001/T002 → Complaints about advertised-but-unavailable headphones
- T004 → Abusive ticket requiring moderation

### 4.2 ChromaDB Collections

**`store_policies`** (5 documents):
| ID | Category | Content |
|----|----------|---------|
| policy_mod | moderation | Profanity/abuse tiers, bans |
| policy_refund | returns | 30-day refund, 90-day defect |
| policy_restock | inventory | Restock triggers, campaign pause mandate |
| policy_ads | advertising | OOS product ad prohibition |
| policy_comms | customer_service | Response SLAs, goodwill gestures |

**`past_incidents`** (3 documents, with metadata):
| ID | Type | Revenue Impact |
|----|------|---------------|
| inc_stockout_campaign | stockout_during_campaign | 47% drop |
| inc_shipping_delay | shipping_delay | low |
| inc_cascade_stockout | multi_sku_stockout | $22K weekly |

---

## 5. Configuration & Environment

### 5.1 Environment Variables (`backend/.env`)

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `DIAL_ENDPOINT` | Yes | — | Azure OpenAI endpoint (via DIAL proxy) |
| `DIAL_API_KEY` | Yes | — | API key |
| `DIAL_DEPLOYMENT` | Yes | — | Model deployment name |
| `DIAL_API_VERSION` | Yes | — | API version |
| `DATA_DIR` | No | `backend/` | Data directory for DB + Chroma |
| `OPSBRAIN_API_KEY` | No | — | API key for write endpoints |
| `LANGFUSE_PUBLIC_KEY` | No | — | Langfuse tracing |
| `LANGFUSE_SECRET_KEY` | No | — | Langfuse tracing |
| `LANGFUSE_HOST` | No | cloud.langfuse.com | Langfuse host |
| `LANGCHAIN_API_KEY` | No | — | LangSmith tracing |

### 5.2 Docker Configuration

**Backend Dockerfile**: Python 3.12-slim, installs requirements, copies `agents/` and `main.py`, runs `setup_db.py` on build, starts with `uvicorn main:app --host 0.0.0.0 --port 8000`.

**Frontend Dockerfile**: Node 22 → Vite build → Nginx serve with `/api/` proxy to backend.

**docker-compose.yml**: Backend on 8000, Frontend on 3000, named volumes for SQLite + Chroma persistence.

---

## 6. Testing

### 6.1 Backend Tests (`backend/tests/test_agents.py`)

93 test methods across 9 test classes:

| Class | Tests | Description |
|-------|-------|-------------|
| `TestQuerySqlite` | 8 | DB queries: daily_sales, inventory, campaigns, OOS conflicts, invalid SQL |
| `TestProductSales` | 6 | product_sales table existence, columns, joins, aggregation |
| `TestMarketingChannel` | 5 | channel column, known values, per-channel aggregation |
| `TestExecuteActionTool` | 8 | DB write tests with save/restore: restock, pause_campaign, close_ticket |
| `TestSearchPolicies` | 4 | Policy retrieval for moderation, refunds, inventory |
| `TestSearchPastIncidents` | 4 | Incident search, multi-result, edge cases |
| `TestCrossDomainRegex` | 9 | Regex patterns: matches/non-matches for cross-domain queries |
| `TestAgentState` | 11 | State structure, specialist agents set, tool schemas, graph compilation |

Test fixtures: `setup_db.py` is run during Docker build; tests assume pre-seeded database at `DB_PATH`.

### 6.2 Run Commands

```bash
# From backend/
pytest tests/ -v              # All tests
pytest tests/ -v -k "restock"  # Filter by keyword
```

---

## 7. LLM Configuration

```python
llm = AzureChatOpenAI(
    azure_endpoint=os.getenv("DIAL_ENDPOINT"),
    api_key=os.getenv("DIAL_API_KEY"),
    azure_deployment=os.getenv("DIAL_DEPLOYMENT"),
    api_version=os.getenv("DIAL_API_VERSION"),
    temperature=0,  # Deterministic output
)
```

All agents share the same `llm` instance. Tool-binding creates per-agent instances via `llm.bind_tools(tools)`. Temperature=0 for deterministic routing and analysis.

---

## 8. Key Design Decisions

1. **Inline styles over CSS variables**: All UI components use React inline `style={...}` driven by a `ThemeContext`. This avoids class-name coupling and makes dark/light mode a simple context swap.
2. **Multi-turn tool loop**: Each agent node runs a `while True` loop executing tools until the LLM produces a content response — avoids the need for explicit tool-using sub-graphs.
3. **Message cleanup before LLM calls**: Supervisor and agent nodes both strip un-responded tool calls from history to prevent OpenAI 400 errors on graph re-entry (state replay).
4. **HITL via state field**: `pending_actions` collected during agent execution, surfaced via SSE, cleared via `POST /api/action`, re-routed to the originating agent via `sender` field.
5. **No audio endpoint removed**: `/api/audio` endpoint removed in cleanup — it depended on OpenAI Whisper which the DIAL proxy did not expose. All imports (`OpenAI`, `UploadFile`, `File`, `uuid`) were unreferenced after removal.
