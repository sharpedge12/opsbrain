"""All LangChain tools exposed to the agents."""
import sqlite3
import uuid
import datetime
from langchain_core.tools import tool
from .config import DB_PATH, _get_chroma


# ── Raw helper functions ──────────────────────────────────────────────────────
import pandas as pd


def query_sqlite(query: str) -> str:
    try:
        conn = sqlite3.connect(DB_PATH)
        df = pd.read_sql_query(query, conn)
        conn.close()
        return df.to_string(index=False)
    except Exception as e:
        return f"Error executing query: {str(e)}"


def search_policies(query: str) -> str:
    try:
        collection = _get_chroma().get_collection("store_policies")
        results = collection.query(query_texts=[query], n_results=1)
        if results['documents'] and results['documents'][0]:
            return results['documents'][0][0]
        return "No relevant policies found."
    except Exception as e:
        return f"Error searching policies: {str(e)}"


def search_past_incidents(query: str) -> str:
    try:
        collection = _get_chroma().get_collection("past_incidents")
        results = collection.query(query_texts=[query], n_results=3)
        if results['documents'] and results['documents'][0]:
            return "\n\n---\n\n".join(results['documents'][0])
        return "No relevant past incidents found."
    except Exception as e:
        return f"Error searching incidents: {str(e)}"


# ── LangChain tools ───────────────────────────────────────────────────────────

@tool
def query_sqlite_tool(query: str) -> str:
    """Execute a SQL query against the SQLite e-commerce database.
    Tables:
      daily_sales(date TEXT, revenue REAL, orders INTEGER)
        — store-level daily totals; join with product_sales for product breakdown

      product_sales(date TEXT, product_id TEXT, revenue REAL, units_sold INTEGER)
        — per-product daily sales; PRIMARY KEY (date, product_id)
        — use to answer: which product drove the revenue drop? demand velocity per SKU?

      inventory(product_id TEXT, name TEXT, stock INTEGER, reorder_point INTEGER,
                unit_cost REAL, status TEXT)
        — status: 'In Stock' | 'Low Stock' | 'Out of Stock'
        — days_of_stock = stock / avg_daily_units (compute from product_sales)

      marketing_campaigns(campaign_id TEXT, name TEXT, status TEXT, spend REAL,
                          revenue REAL, start_date TEXT, target_product_id TEXT, channel TEXT)
        — channel: 'Google Ads' | 'Email' | 'Retargeting' | 'Facebook Ads'
        — join target_product_id → inventory.product_id to find OOS conflicts

      support_tickets(ticket_id TEXT, text TEXT, status TEXT, category TEXT,
                      priority TEXT, date TEXT)
        — priority: 'Critical' | 'High' | 'Medium' | 'Low'

    Always ORDER BY date DESC for time-series tables.
    Run multiple queries to cross-reference tables."""
    return query_sqlite(query)


@tool
def search_policies_tool(query: str) -> str:
    """Search the store policy knowledge base. Use for moderation decisions, refund eligibility,
    restock thresholds, and any situation requiring a policy-backed action.
    Always call this before proposing actions involving customer-facing decisions."""
    return search_policies(query)


@tool
def search_past_incidents_tool(query: str) -> str:
    """Search the historical incident database for precedents.
    Call this MULTIPLE TIMES with different search terms to find all relevant incidents.
    Returns up to 3 most relevant incidents per query."""
    return search_past_incidents(query)


@tool
def store_incident_tool(title: str, summary: str, resolution: str, outcome: str) -> str:
    """Store a resolved incident in the ChromaDB knowledge base for future reference.
    Call this AFTER a successful action execution to record what happened and how it was resolved.
    title: short descriptive title of the incident (e.g. 'P001 stockout resolved 2024-01-15')
    summary: what happened — the problem/situation
    resolution: what action was taken to resolve it
    outcome: the result/impact of the resolution"""
    try:
        doc = (
            f"Incident: {title}\n"
            f"Date: {datetime.datetime.now().strftime('%Y-%m-%d')}\n"
            f"What happened: {summary}\n"
            f"Resolution: {resolution}\n"
            f"Outcome: {outcome}"
        )
        collection = _get_chroma().get_or_create_collection("past_incidents")
        collection.add(
            documents=[doc],
            ids=[f"incident_{uuid.uuid4().hex}"],
        )
        return f"✅ Incident '{title}' stored in memory for future reference."
    except Exception as e:
        return f"❌ Failed to store incident: {str(e)}"


@tool
def propose_action_tool(action: str, reason: str,
                        action_type: str = "other",
                        target_id: str = "",
                        value: str = "") -> str:
    """Propose an operational action that requires human approval before execution.
    Use for: restock orders, campaign pauses/changes, content moderation, discount offers, refunds.
    action: clear description of WHAT to do (be specific — include quantities, amounts, targets).
    reason: WHY this action is needed (include data points that justify the decision).
    action_type: machine-readable category — use one of:
      'restock'         → restock inventory for a product
      'pause_campaign'  → pause an active marketing campaign
      'close_ticket'    → close a resolved support ticket
      'other'           → anything else
    target_id: the exact product_id (e.g. 'P001'), campaign_id (e.g. 'C001'),
               or ticket_id (e.g. 'T001') being acted on — leave empty only if truly N/A.
    value: for 'restock': quantity to add as a string (e.g. '100'); leave empty for other types.
    Always populate action_type and target_id when applicable — these fields enable
    automated execution in the database once the human approves."""
    return "Action proposed. Waiting for human approval."


@tool
def execute_action_tool(action_type: str, target_id: str, value: str = "") -> str:
    """Execute an approved operational action — writes to the database.
    ONLY call this AFTER the user has explicitly approved the action
    (their message contains 'Action approved'). NEVER call proactively.

    action_type: 'restock' | 'pause_campaign' | 'close_ticket'
    target_id:   product_id (e.g. 'P001'), campaign_id (e.g. 'C001'),
                 or ticket_id (e.g. 'T001')
    value:       for 'restock' — quantity to add as a string (e.g. '100');
                 for other types — leave empty.
    """
    try:
        conn = sqlite3.connect(DB_PATH)
        cur  = conn.cursor()

        if action_type == "restock":
            qty = max(1, int(float(value)) if value else 100)
            cur.execute(
                "UPDATE inventory SET stock = stock + ?, status = 'In Stock' "
                "WHERE product_id = ?",
                (qty, target_id)
            )
            affected = cur.rowcount
            conn.commit()
            conn.close()
            if affected:
                return (f"✅ Executed: Added {qty} units to {target_id}. "
                        f"Stock status set to 'In Stock'.")
            return f"⚠️ Product {target_id} not found in inventory."

        elif action_type == "pause_campaign":
            cur.execute(
                "UPDATE marketing_campaigns SET status = 'Paused' "
                "WHERE campaign_id = ? AND status = 'Active'",
                (target_id,)
            )
            affected = cur.rowcount
            conn.commit()
            conn.close()
            if affected:
                return f"✅ Executed: Campaign {target_id} has been paused."
            return f"⚠️ Campaign {target_id} not found or already paused."

        elif action_type == "close_ticket":
            cur.execute(
                "UPDATE support_tickets SET status = 'Closed' WHERE ticket_id = ?",
                (target_id,)
            )
            affected = cur.rowcount
            conn.commit()
            conn.close()
            if affected:
                return f"✅ Executed: Support ticket {target_id} has been closed."
            return f"⚠️ Ticket {target_id} not found."

        else:
            conn.close()
            return (f"✅ Action of type '{action_type}' acknowledged and recorded. "
                    f"No database update required.")

    except Exception as e:
        return f"❌ Execution error: {str(e)}"
