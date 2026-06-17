# OpsBrain

AI-powered e-commerce operations intelligence platform. Ask business questions in natural language — the system analyzes live data across sales, inventory, marketing, and support, then proposes or executes operational actions via human-in-the-loop approval.

## Quick Start

### Prerequisites

- Docker & Docker Compose
- A DIAL/Azure OpenAI endpoint with GPT-4o deployment

### Setup

```bash
# 1. Configure environment
cp backend/.env.example backend/.env
# Edit backend/.env with your DIAL endpoint, API key, deployment, and API version

# 2. Build & run
docker compose up --build
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:8000

### Local Development (without Docker)

```bash
# Backend
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
python setup_db.py          # Seed the database
uvicorn main:app --reload   # http://localhost:8000

# Frontend
cd frontend
npm install
npm run dev                 # http://localhost:5173 (proxies /api/* to :8000)
```

## Architecture

```
User → Frontend (React) → API (FastAPI) → Agent System (LangGraph) → DB (SQLite + ChromaDB)
                                              │
                                         Supervisor → [Sales, Inventory, Marketing, Support, Memory]
                                              │
                                         ReflectionAgent (cross-domain synthesis)
```

See [docs/HLD.md](docs/HLD.md) and [docs/LLD.md](docs/LLD.md) for detailed design.

## Usage

Try these example queries:

| Query | What happens |
|-------|-------------|
| "Why did sales drop yesterday?" | Cross-domain: Sales→Inventory→Marketing→Support→Reflection |
| "Which products are low on stock?" | InventoryAgent analyzes stock levels |
| "How is the Summer Audio Sale performing?" | MarketingAgent calculates ROAS/ROI |
| "Check ticket T004 and decide what to do" | SupportAgent classifies, searches policies, proposes action |
| "Show me all contributing factors" | Multi-domain synthesis |

## Testing

```bash
cd backend
pytest tests/ -v
```

## Tech Stack

- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS + Recharts
- **Backend**: Python 3.12 + FastAPI + LangGraph + LangChain
- **LLM**: Azure OpenAI (GPT-4o) via DIAL proxy
- **Database**: SQLite + ChromaDB (vector store)
- **Container**: Docker Compose

## Project Structure

```
opsbrain/
├── backend/
│   ├── main.py              # FastAPI application + API endpoints
│   ├── agents/              # LangGraph agent system
│   │   ├── config.py        # LLM client, DB paths, ChromaDB
│   │   ├── state.py         # AgentState TypedDict
│   │   ├── graph.py         # LangGraph workflow definition
│   │   ├── supervisor.py    # Message routing logic
│   │   ├── nodes.py         # Agent node factory + domain agents
│   │   ├── reflection.py    # Cross-domain synthesis agent
│   │   └── tools.py         # LangChain tools (SQL, Chroma, HITL)
│   ├── agent.py             # Compatibility re-export shim
│   ├── setup_db.py          # Database seeder
│   ├── tests/
│   │   └── test_agents.py   # 93 tests across 9 test classes
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── App.tsx          # Root layout
│       ├── hooks/useChat.ts # SSE chat stream + state management
│       ├── components/      # React components
│       └── theme.ts         # Light/dark design tokens
├── docs/
│   ├── HLD.md              # High-Level Design
│   └── LLD.md              # Low-Level Design
├── docker-compose.yml
└── README.md
```
