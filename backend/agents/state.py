"""AgentState TypedDict and reducer helpers."""
from typing import TypedDict, Annotated, Sequence, List, Dict, Any
import operator


def merge_actions(existing: List[Dict], new: List[Dict]) -> List[Dict]:
    if new == "CLEAR":
        return []
    if not existing:
        return new
    return existing + new


class AgentState(TypedDict):
    messages: Annotated[Sequence[Any], operator.add]
    next_agent: str
    pending_actions: Annotated[List[Dict[str, Any]], merge_actions]
    sender: str
    requires_synthesis: bool   # True when a multi-domain root-cause query is in flight
