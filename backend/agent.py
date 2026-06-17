"""Compatibility shim — re-exports everything from the agents/ package.

The test suite (tests/test_agents.py) imports directly from `agent`, so this
file must remain and re-export all public symbols.  All logic now lives in the
`agents/` sub-package.
"""
# Re-export everything tests and main.py import from this module
from agents import (  # noqa: F401
    DB_PATH,
    CHROMA_PATH,
    CHECKPOINT_PATH,
    llm,
    AgentState,
    merge_actions,
    query_sqlite,
    search_policies,
    search_past_incidents,
    query_sqlite_tool,
    search_policies_tool,
    search_past_incidents_tool,
    store_incident_tool,
    propose_action_tool,
    execute_action_tool,
    sales_agent,
    inventory_agent,
    marketing_agent,
    support_agent,
    memory_agent,
    reflection_agent,
    SPECIALIST_AGENTS,
    REFLECTION_SYSTEM,
    supervisor_node,
    CROSS_DOMAIN_RE,
    CROSS_DOMAIN_SEQUENCE,
    app,
)
