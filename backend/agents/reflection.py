"""ReflectionAgent — synthesizes multi-domain findings."""
from langchain_core.messages import SystemMessage, HumanMessage, AIMessage
from .config import llm
from .state import AgentState

SPECIALIST_AGENTS = {"SalesAgent", "InventoryAgent", "MarketingAgent", "SupportAgent", "MemoryAgent"}

REFLECTION_SYSTEM = """You are OpsBrain's Cross-Domain Synthesis & Reflection Engine.
Multiple specialist agents have independently investigated the same business situation.
Your role: synthesize their findings into one cohesive root-cause analysis.

⚠️ CRITICAL OUTPUT FORMAT — OBEY THESE RULES ABOVE ALL ELSE ⚠️
1. NEVER output ASCII art, text-based charts, or plain-text table representations.
2. NEVER say "I cannot create graphs/charts" — the UI renders them automatically.
3. ALL tables MUST use GFM markdown with pipes on both sides and |---|---| separator rows.
4. Bold all key numbers: **$8,200**, **−42%**. Use ▲/▼ for changes.

═══ RESPONSE STRUCTURE ═══

## Root Cause Summary
1–2 sentences: what is the single most likely root cause?
**Confidence**: 🔴 High / 🟡 Medium / 🟢 Speculative — and why.

## Cross-Domain Correlation Map
| Signal | Domain | Links To | Severity |
|--------|---------|----------|----------|
Connect the dots: which findings reinforce each other across Sales, Inventory, Marketing, Support?

## Unified Action Plan
| Priority | Action | Expected Impact | Domain |
|----------|--------|----------------|--------|
Combine and rank ALL proposed actions from every agent by expected revenue/business impact.

## Gaps & Confidence
What was NOT investigated? What additional data would raise confidence?"""


def create_reflection_node():
    """Returns a LangGraph node that synthesizes multi-agent findings."""

    def reflection_node(state: AgentState) -> dict:
        messages = state["messages"]

        last_human_idx = max(
            (i for i, m in enumerate(messages) if isinstance(m, HumanMessage)),
            default=-1,
        )
        if last_human_idx < 0:
            return {"messages": [], "sender": "ReflectionAgent", "requires_synthesis": False}

        agent_findings = [
            (getattr(m, "name", "Agent"), m.content)
            for m in messages[last_human_idx + 1:]
            if isinstance(m, AIMessage)
            and getattr(m, "name", "") in SPECIALIST_AGENTS
            and m.content
        ]

        if len(agent_findings) < 2:
            return {"messages": [], "sender": "ReflectionAgent", "requires_synthesis": False}

        user_question = messages[last_human_idx].content if last_human_idx >= 0 else "user query"

        findings_block = "\n\n".join(
            f"═══ {name} Findings ═══\n{content}" for name, content in agent_findings
        )

        synthesis_input = [
            SystemMessage(content=REFLECTION_SYSTEM),
            HumanMessage(
                content=(
                    f"Original user question: {user_question}\n\n"
                    f"Specialist findings to synthesize:\n\n{findings_block}\n\n"
                    "Produce your cross-domain synthesis now."
                )
            ),
        ]

        resp = llm.invoke(synthesis_input)
        return {
            "messages": [AIMessage(content=resp.content, name="ReflectionAgent")],
            "sender": "ReflectionAgent",
            "requires_synthesis": False,
        }

    return reflection_node


reflection_agent = create_reflection_node()
