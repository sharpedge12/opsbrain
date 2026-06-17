"""Supervisor node — routes messages to the correct specialist agent.

Improvements over the original:
 1. HITL guaranteed routing: if "Action approved/rejected" in the message,
    route directly back to state["sender"] (the agent that proposed the action).
 2. Semantic cross-domain fallback: when the fast regex doesn't match but
    the query is long (>40 chars) and question-like, run an LLM classifier.
"""
import re
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage, ToolMessage
from .config import llm
from .state import AgentState
from .reflection import SPECIALIST_AGENTS

# ── Cross-domain detection ────────────────────────────────────────────────────
CROSS_DOMAIN_RE = re.compile(
    r"why.*(drop|low|slow|bad|down|decline|fell|fall|issue|happen)|"
    r"root.?cause|contributing.factor|all.*(factor|issue|problem)|"
    r"correlat|full.picture|complete.*analysis|"
    r"everything.*wrong|caused.by|diagnos|"
    r"investigate.*all|show.*all|"
    r"summarize.*business|business.*health|"
    r"all.*domain|cross.?domain|overall.*status|"
    r"was.*drop.*(inventory|marketing|support|customer)|"
    r"what.*happen(ed)?.*yesterday",
    re.IGNORECASE,
)

_QUESTION_RE = re.compile(r"\b(why|what|how|which|where|when|is|are|does|did)\b", re.IGNORECASE)

# Order in which domain agents are consulted for cross-domain queries
CROSS_DOMAIN_SEQUENCE = ["SalesAgent", "InventoryAgent", "MarketingAgent", "SupportAgent"]

# HITL approval/rejection pattern
_HITL_RE = re.compile(r"\baction\s+(approved|rejected)\b", re.IGNORECASE)


def _is_cross_domain_llm(query: str) -> bool:
    """LLM semantic fallback for cross-domain detection (only for long, ambiguous queries)."""
    try:
        prompt = (
            "Does this question require investigating MULTIPLE business domains together "
            "(sales AND inventory AND marketing AND/OR support) to give a complete answer?\n"
            f"Question: {query}\n"
            "Answer ONLY 'yes' or 'no'."
        )
        resp = llm.invoke([
            SystemMessage(content="You are a query classifier. Reply only yes or no."),
            HumanMessage(content=prompt),
        ])
        return resp.content.strip().lower().startswith("y")
    except Exception:
        return False


def supervisor_node(state: AgentState):
    messages = state["messages"]
    requires_synthesis = state.get("requires_synthesis", False)

    last_human_idx = max(
        (i for i, m in enumerate(messages) if isinstance(m, HumanMessage)),
        default=-1,
    )

    agents_this_turn = {
        getattr(m, "name", "")
        for m in messages[last_human_idx + 1:]
        if isinstance(m, AIMessage)
        and getattr(m, "name", "") in SPECIALIST_AGENTS
        and m.content
    }

    reflection_done = any(
        isinstance(m, AIMessage)
        and getattr(m, "name", "") == "ReflectionAgent"
        and m.content
        for m in messages[last_human_idx + 1:]
    )

    # ── Multi-domain synthesis mode ───────────────────────────────────────────
    if requires_synthesis:
        if reflection_done:
            return {"next_agent": "END"}
        pending = [a for a in CROSS_DOMAIN_SEQUENCE if a not in agents_this_turn]
        if not pending:
            return {"next_agent": "ReflectionAgent"}
        return {"next_agent": pending[0]}

    # ── Single-domain mode: agent already responded → END ─────────────────────
    if agents_this_turn:
        return {"next_agent": "END"}

    # Resolve last human message text
    last_human_content = ""
    if last_human_idx >= 0 and isinstance(messages[last_human_idx], HumanMessage):
        last_human_content = str(messages[last_human_idx].content)

    # ── HITL guaranteed routing ───────────────────────────────────────────────
    # If the user approved/rejected an action, route directly back to the agent
    # that proposed it (tracked in state["sender"]).
    if _HITL_RE.search(last_human_content):
        last_agent = state.get("sender", "")
        if last_agent in SPECIALIST_AGENTS:
            return {"next_agent": last_agent}

    # ── LLM routing ───────────────────────────────────────────────────────────
    routing_prompt = """You are the Supervisor. Route the user's latest message to the correct specialist agent.

Available agents and their EXACT domains:
- SalesAgent     → revenue figures, order counts, sales trends, financial performance
- InventoryAgent → stock levels, product availability, restock requests
- MarketingAgent → campaign performance, promotions, ad spend vs revenue
- SupportAgent   → support tickets (ANY ticket ID such as T001, T004, etc.), customer complaints, content moderation, policy enforcement, refund requests
- MemoryAgent    → past incidents, historical resolutions, precedent cases

Routing rules:
1. Route to ONE agent whose domain best matches the latest human message.
2. If the query mentions a ticket ID (e.g. T004, ticket #3) → SupportAgent, always.
3. If an agent already returned data or a report this turn → output END.
4. If the message is a greeting, acknowledgement, "thanks", or completely off-topic → output END.
5. Never route to the same agent twice in a row unless the previous attempt errored.

Return ONLY the exact agent name or END. No punctuation, no explanation."""

    sys_msg = SystemMessage(content=routing_prompt)

    # Strip un-responded tool calls before sending to LLM
    clean_messages = []
    for msg in messages:
        if hasattr(msg, "tool_calls") and getattr(msg, "tool_calls"):
            msg_idx = list(messages).index(msg)
            has_all_responses = all(
                any(
                    isinstance(m, ToolMessage) and m.tool_call_id == tc["id"]
                    for m in messages[msg_idx + 1:]
                )
                for tc in getattr(msg, "tool_calls")
            )
            if has_all_responses:
                clean_messages.append(msg)
            else:
                clean_messages.append(
                    AIMessage(content=msg.content or "", name=getattr(msg, "name", None))
                )
        else:
            clean_messages.append(msg)

    response = llm.invoke([sys_msg] + clean_messages)
    next_agent = response.content.strip()

    if next_agent not in [*SPECIALIST_AGENTS, "END"]:
        return {"messages": [AIMessage(content=response.content, name="Supervisor")], "next_agent": "END"}

    # When routing to a real agent, check for cross-domain query
    if next_agent != "END":
        if CROSS_DOMAIN_RE.search(last_human_content):
            return {"next_agent": next_agent, "requires_synthesis": True}
        # Semantic LLM fallback for longer queries that regex missed
        if len(last_human_content) > 40 and _QUESTION_RE.search(last_human_content):
            if _is_cross_domain_llm(last_human_content):
                return {"next_agent": next_agent, "requires_synthesis": True}

    # When routing to END with no agent answer yet → direct chat response
    if next_agent == "END":
        last_ai_idx = max(
            (i for i, m in enumerate(clean_messages) if isinstance(m, AIMessage)),
            default=-1,
        )
        if last_human_idx > last_ai_idx:
            chat_sys = SystemMessage(content="""You are OpsBrain, an AI e-commerce operations intelligence platform.
The user sent a message that doesn't need a specialist agent — respond directly.

Guidelines:
- Greetings → introduce yourself in 2–3 sentences: you handle deep-dive analysis across sales performance, inventory health, marketing ROI, support ticket moderation, and historical incident playbooks. Mention you use live data.
- "Thanks" / acknowledgements → brief, warm, professional reply.
- Capability questions → give a concrete list with 1-line descriptions of each domain.
- Off-topic questions → politely note your focus area and offer what you CAN help with.
- NEVER ask clarifying questions. NEVER ask which department something belongs to. If in doubt, offer to help with all domains.""")
            chat_resp = llm.invoke([chat_sys] + clean_messages)
            return {"messages": [AIMessage(content=chat_resp.content, name="Supervisor")], "next_agent": "END"}

    return {"next_agent": next_agent}
