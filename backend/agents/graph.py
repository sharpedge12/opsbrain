"""LangGraph workflow — compiles and exposes the `app` object.

Uses MemorySaver by default.  For persistent checkpoint storage, swap
MemorySaver for AsyncSqliteSaver (from langgraph.checkpoint.sqlite.aio)
inside a running async context — see the async-sqlite branch.
"""
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import MemorySaver

from .state import AgentState
from .nodes import sales_agent, inventory_agent, marketing_agent, support_agent, memory_agent
from .reflection import reflection_agent
from .supervisor import supervisor_node


# ── Build graph ───────────────────────────────────────────────────────────────
workflow = StateGraph(AgentState)
workflow.add_node("Supervisor",      supervisor_node)
workflow.add_node("SalesAgent",      sales_agent)
workflow.add_node("InventoryAgent",  inventory_agent)
workflow.add_node("MarketingAgent",  marketing_agent)
workflow.add_node("SupportAgent",    support_agent)
workflow.add_node("MemoryAgent",     memory_agent)
workflow.add_node("ReflectionAgent", reflection_agent)

workflow.add_edge(START, "Supervisor")

for _agent in ["SalesAgent", "InventoryAgent", "MarketingAgent", "SupportAgent", "MemoryAgent", "ReflectionAgent"]:
    workflow.add_edge(_agent, "Supervisor")

workflow.add_conditional_edges(
    "Supervisor",
    lambda state: state["next_agent"],
    {
        "SalesAgent":      "SalesAgent",
        "InventoryAgent":  "InventoryAgent",
        "MarketingAgent":  "MarketingAgent",
        "SupportAgent":    "SupportAgent",
        "MemoryAgent":     "MemoryAgent",
        "ReflectionAgent": "ReflectionAgent",
        "END":             END,
    },
)

memory = MemorySaver()
app = workflow.compile(checkpointer=memory)
