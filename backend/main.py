import sqlite3
import os
import io
from typing import Optional

from fastapi import FastAPI, HTTPException, Header, Depends
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import json
import pandas as pd

from agents import app as langgraph_app, CROSS_DOMAIN_RE, SPECIALIST_AGENTS, DB_PATH
from langchain_core.messages import HumanMessage, AIMessage

# ── Optional Langfuse callback ────────────────────────────────────────────────
def _get_langfuse_callbacks() -> list:
    """Return a Langfuse CallbackHandler list if credentials are configured."""
    pub  = os.getenv("LANGFUSE_PUBLIC_KEY")
    sec  = os.getenv("LANGFUSE_SECRET_KEY")
    host = os.getenv("LANGFUSE_HOST", "https://cloud.langfuse.com")
    if pub and sec:
        try:
            from langfuse.callback import CallbackHandler  # type: ignore[import]
            return [CallbackHandler(public_key=pub, secret_key=sec, host=host)]
        except Exception:
            pass
    return []

# ── API-key auth dependency ───────────────────────────────────────────────────
_OPSBRAIN_API_KEY: Optional[str] = os.getenv("OPSBRAIN_API_KEY")

def verify_api_key(x_api_key: Optional[str] = Header(default=None)) -> None:
    """Enforce X-API-Key header on write/sensitive endpoints.
    If OPSBRAIN_API_KEY is not set in .env, auth is disabled (dev mode).
    """
    if _OPSBRAIN_API_KEY and x_api_key != _OPSBRAIN_API_KEY:
        raise HTTPException(status_code=401, detail="Invalid or missing X-API-Key header.")

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class ChatRequest(BaseModel):
    message: str
    thread_id: str

class ActionResponse(BaseModel):
    action_index: int
    thread_id: str
    approved: bool
    feedback: str = ""

@app.get("/api/status")
async def get_status():
    """Health + live DB snapshot for the frontend status bar."""
    try:
        conn = sqlite3.connect(DB_PATH)
        cur  = conn.cursor()

        cur.execute("SELECT COUNT(*) FROM inventory WHERE status = 'Out of Stock'")
        oos_count = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM inventory WHERE status = 'Low Stock'")
        low_count = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM marketing_campaigns WHERE status = 'Active'")
        active_campaigns = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM support_tickets WHERE status = 'Open'")
        open_tickets = cur.fetchone()[0]

        cur.execute("SELECT COUNT(*) FROM support_tickets WHERE status = 'Open' AND priority = 'Critical'")
        critical_tickets = cur.fetchone()[0]

        cur.execute("SELECT revenue FROM daily_sales ORDER BY date DESC LIMIT 1")
        row = cur.fetchone()
        latest_revenue = row[0] if row else 0.0

        cur.execute("SELECT revenue FROM daily_sales ORDER BY date DESC LIMIT 1 OFFSET 1")
        row = cur.fetchone()
        prev_revenue = row[0] if row else 0.0

        conn.close()

        revenue_change_pct = (
            round((latest_revenue - prev_revenue) / prev_revenue * 100, 1)
            if prev_revenue else 0.0
        )

        return {
            "status": "ok",
            "inventory": {
                "out_of_stock":  oos_count,
                "low_stock":     low_count,
            },
            "campaigns": {
                "active": active_campaigns,
            },
            "support": {
                "open_tickets":    open_tickets,
                "critical_tickets": critical_tickets,
            },
            "sales": {
                "latest_revenue":     latest_revenue,
                "revenue_change_pct": revenue_change_pct,
            },
        }
    except Exception as e:
        return {"status": "error", "detail": str(e)}


@app.post("/api/chat")
async def chat(request: ChatRequest):
    langfuse_cbs = _get_langfuse_callbacks()
    config = {
        "configurable": {"thread_id": request.thread_id},
        "recursion_limit": 25,
        **({"callbacks": langfuse_cbs} if langfuse_cbs else {}),
    }

    async def event_generator():
        last_sent_content: str | None = None
        action_counter = 0
        is_cross_domain = bool(CROSS_DOMAIN_RE.search(request.message))
        try:
            async for event in langgraph_app.astream(
                {"messages": [HumanMessage(content=request.message)]},
                config=config,
                stream_mode="updates",
            ):
                for node_name, delta in event.items():
                    if node_name.startswith("__"):
                        continue

                    tools_used = []
                    for msg in delta.get("messages", []):
                        if hasattr(msg, "tool_calls") and msg.tool_calls:
                            for tc in msg.tool_calls:
                                tools_used.append(tc["name"])

                    yield f"data: {json.dumps({'type': 'step', 'agent': node_name, 'tools': tools_used, 'next': delta.get('next_agent')})}\n\n"

                    for msg in delta.get("messages", []):
                        if (
                            isinstance(msg, AIMessage)
                            and msg.content
                            and not (hasattr(msg, "tool_calls") and msg.tool_calls)
                            and msg.content != last_sent_content
                        ):
                            is_intermediate = (
                                is_cross_domain
                                and node_name in SPECIALIST_AGENTS
                                and node_name != "ReflectionAgent"
                            )
                            if not is_intermediate:
                                last_sent_content = msg.content
                                yield f"data: {json.dumps({'type': 'message', 'content': msg.content, 'sender': getattr(msg, 'name', None) or node_name})}\n\n"

                    for action in delta.get("pending_actions", []):
                        if isinstance(action, dict):
                            yield f"data: {json.dumps({'type': 'action_required', 'action': action.get('action'), 'reason': action.get('reason'), 'agent': action.get('agent'), 'action_index': action_counter})}\n\n"
                            action_counter += 1

        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'content': str(e)})}\n\n"
        finally:
            yield "data: [DONE]\n\n"

    return StreamingResponse(event_generator(), media_type="text/event-stream")


@app.post("/api/action", dependencies=[Depends(verify_api_key)])
async def handle_action(response: ActionResponse):
    config = {"configurable": {"thread_id": response.thread_id}}

    state = langgraph_app.get_state(config)
    if not state or not state.values.get("messages"):
        raise HTTPException(status_code=400, detail="Thread not found.")

    langgraph_app.update_state(config, {"pending_actions": "CLEAR"}, as_node="Supervisor")

    return {"status": "resumed"}


@app.get("/api/export/csv")
async def export_csv(thread_id: str):
    config = {"configurable": {"thread_id": thread_id}}
    state = langgraph_app.get_state(config)

    if not state or not state.values.get("messages"):
        raise HTTPException(status_code=404, detail="Thread not found")

    messages = state.values["messages"]
    data = []
    for m in messages:
        role = "user" if isinstance(m, HumanMessage) else "ai"
        content = m.content
        data.append({"role": role, "content": content})

    df = pd.DataFrame(data)
    buf = io.StringIO()
    df.to_csv(buf, index=False)
    buf.seek(0)
    filename = f"export_{thread_id}.csv"
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
