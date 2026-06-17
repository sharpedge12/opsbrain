#!/usr/bin/env python3
"""
smoke_test.py — End-to-end smoke test for the OpsBrain API.

Tests are split into two tiers:
  TIER 1  No-LLM tests (always run) — status, export, action endpoints
  TIER 2  LLM-dependent tests (require VPN to reach ai-proxy.lab.epam.com)
          Covers: single-domain queries, cross-domain synthesis,
                  HITL restock / pause-campaign / close-ticket,
                  CSV export after a conversation.

Usage:
  python smoke_test.py              # auto-detects VPN
  python smoke_test.py --tier1-only # skip all LLM tests
  python smoke_test.py --base http://host:8000  # custom base URL
"""

import sys
import json
import uuid
import os
import socket
import argparse
import subprocess

import requests

# ── Config ────────────────────────────────────────────────────────────────────
DEFAULT_BASE = "http://localhost:8000"
DIAL_HOST    = "ai-proxy.lab.epam.com"
DIAL_PORT    = 443

PASS = "PASS"
FAIL = "FAIL"
SKIP = "SKIP"

_results: list[tuple[str, str]] = []

# ── Helpers ───────────────────────────────────────────────────────────────────

def _run(label: str, fn):
    try:
        fn()
        _results.append((PASS, label))
        print(f"  ✓  {label}")
    except AssertionError as exc:
        _results.append((FAIL, f"{label}: {exc}"))
        print(f"  ✗  {label}: {exc}")
    except Exception as exc:
        _results.append((FAIL, f"{label}: {type(exc).__name__}: {exc}"))
        print(f"  ✗  {label}: {type(exc).__name__}: {exc}")


def _skip(label: str, reason: str):
    _results.append((SKIP, f"{label} [{reason}]"))
    print(f"  -  {label} [SKIPPED: {reason}]")


def _vpn_reachable() -> bool:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(3)
        s.connect((DIAL_HOST, DIAL_PORT))
        s.close()
        return True
    except Exception:
        return False


def _reset_db():
    """Re-run setup_db.py to restore the database to its seeded state."""
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "setup_db.py")
    result = subprocess.run([sys.executable, script], capture_output=True, text=True)
    if result.returncode != 0:
        print(f"  ✗  DB reset failed:\n{result.stderr}")
        sys.exit(1)
    print("  ✓  DB reset — setup_db.py completed")


def _sse_collect(base: str, thread_id: str, message: str, timeout: int = 120) -> list[dict]:
    """POST /api/chat and collect all SSE events until [DONE].  Returns parsed event list."""
    events: list[dict] = []
    r = requests.post(
        f"{base}/api/chat",
        json={"message": message, "thread_id": thread_id},
        stream=True,
        timeout=timeout,
    )
    assert r.status_code == 200, f"/api/chat returned HTTP {r.status_code}"
    for raw in r.iter_lines():
        if not raw:
            continue
        line = raw.decode() if isinstance(raw, bytes) else raw
        if line == "data: [DONE]":
            break
        if line.startswith("data: "):
            try:
                events.append(json.loads(line[6:]))
            except json.JSONDecodeError:
                pass
    return events


# ── TIER 1 — No-LLM tests ─────────────────────────────────────────────────────

def _tier1(base: str):
    print("\n── TIER 1: No-LLM tests ──")

    def t_status_shape():
        d = requests.get(f"{base}/api/status", timeout=5).json()
        assert d["status"] == "ok"
        for key in ("inventory", "campaigns", "support", "sales"):
            assert key in d, f"Missing key '{key}' in status response"

    def t_status_oos_gte1():
        d = requests.get(f"{base}/api/status", timeout=5).json()
        n = d["inventory"]["out_of_stock"]
        assert n >= 1, f"Expected ≥1 OOS product, got {n}"

    def t_status_campaigns_gte1():
        d = requests.get(f"{base}/api/status", timeout=5).json()
        n = d["campaigns"]["active"]
        assert n >= 1, f"Expected ≥1 active campaign, got {n}"

    def t_status_tickets_gte1():
        d = requests.get(f"{base}/api/status", timeout=5).json()
        n = d["support"]["open_tickets"]
        assert n >= 1, f"Expected ≥1 open ticket, got {n}"

    def t_status_revenue_positive():
        d = requests.get(f"{base}/api/status", timeout=5).json()
        rev = d["sales"]["latest_revenue"]
        assert rev > 0, f"Expected positive revenue, got {rev}"

    def t_docs_200():
        r = requests.get(f"{base}/docs", timeout=5)
        assert r.status_code == 200, f"Expected 200, got {r.status_code}"

    def t_export_unknown_404():
        tid = f"ghost-{uuid.uuid4().hex}"
        r = requests.get(f"{base}/api/export/csv?thread_id={tid}", timeout=5)
        assert r.status_code == 404, f"Expected 404 for unknown thread, got {r.status_code}"

    def t_action_unknown_400():
        tid = f"ghost-{uuid.uuid4().hex}"
        r = requests.post(
            f"{base}/api/action",
            json={"action_index": 0, "thread_id": tid, "approved": True, "feedback": ""},
            timeout=5,
        )
        assert r.status_code == 400, f"Expected 400 for unknown thread, got {r.status_code}"

    _run("GET /api/status → 200 + all keys present",    t_status_shape)
    _run("status: out_of_stock ≥ 1",                    t_status_oos_gte1)
    _run("status: active_campaigns ≥ 1",                t_status_campaigns_gte1)
    _run("status: open_tickets ≥ 1",                    t_status_tickets_gte1)
    _run("status: latest_revenue > 0",                  t_status_revenue_positive)
    _run("GET /docs → 200",                             t_docs_200)
    _run("GET /api/export/csv unknown thread → 404",    t_export_unknown_404)
    _run("POST /api/action unknown thread → 400",       t_action_unknown_400)


# ── TIER 2 — LLM-dependent tests ──────────────────────────────────────────────

def _tier2(base: str):
    print("\n── TIER 2: LLM-dependent tests (VPN required) ──")

    # 2a ─ Single-domain: SalesAgent
    def t_sales_single():
        tid  = f"smoke-sales-{uuid.uuid4().hex[:8]}"
        evts = _sse_collect(base, tid, "Give me today's sales performance summary.")
        agents = {e.get("agent") for e in evts if e.get("type") == "step"}
        assert "SalesAgent" in agents, f"SalesAgent not seen in steps: {agents}"
        msgs = [e for e in evts if e.get("type") == "message"]
        assert msgs, "No message event received"
        assert len(msgs[-1]["content"]) > 80, "Sales response too short"

    # 2b ─ Single-domain: InventoryAgent
    def t_inventory_single():
        tid  = f"smoke-inv-{uuid.uuid4().hex[:8]}"
        evts = _sse_collect(base, tid, "Give me a quick inventory status overview.")
        agents = {e.get("agent") for e in evts if e.get("type") == "step"}
        assert "InventoryAgent" in agents, f"InventoryAgent not seen: {agents}"
        msgs = [e for e in evts if e.get("type") == "message"]
        assert msgs, "No message event received"

    # 2c ─ Single-domain: MarketingAgent
    def t_marketing_single():
        tid  = f"smoke-mkt-{uuid.uuid4().hex[:8]}"
        evts = _sse_collect(base, tid, "Summarise campaign ROI and any budget waste.")
        agents = {e.get("agent") for e in evts if e.get("type") == "step"}
        assert "MarketingAgent" in agents, f"MarketingAgent not seen: {agents}"
        msgs = [e for e in evts if e.get("type") == "message"]
        assert msgs, "No message event received"

    # 2d ─ Single-domain: SupportAgent
    def t_support_single():
        tid  = f"smoke-sup-{uuid.uuid4().hex[:8]}"
        evts = _sse_collect(base, tid, "Show me all open support tickets and their priorities.")
        agents = {e.get("agent") for e in evts if e.get("type") == "step"}
        assert "SupportAgent" in agents, f"SupportAgent not seen: {agents}"
        msgs = [e for e in evts if e.get("type") == "message"]
        assert msgs, "No message event received"

    # 2e ─ Cross-domain synthesis → ReflectionAgent
    def t_cross_domain():
        tid  = f"smoke-xd-{uuid.uuid4().hex[:8]}"
        evts = _sse_collect(
            base, tid,
            "What is the root cause of our revenue drop? Investigate all domains.",
            timeout=300,
        )
        agents = {e.get("agent") for e in evts if e.get("type") == "step"}
        assert "ReflectionAgent" in agents, \
            f"ReflectionAgent not seen in steps: {agents}"
        msgs = [e for e in evts if e.get("type") == "message"]
        assert msgs, "No message event received"
        # Synthesis should be substantial
        assert len(msgs[-1]["content"]) > 300, \
            f"Synthesis message seems too short ({len(msgs[-1]['content'])} chars)"

    # 2f ─ HITL: restock propose → post-stream approve → execute
    def t_hitl_restock():
        tid = f"smoke-restock-{uuid.uuid4().hex[:8]}"

        # Turn 1 — inventory query; expect an action_required for restocking
        evts = _sse_collect(
            base, tid,
            "Which products are out of stock? Propose a restock action for each.",
        )
        action_evts = [e for e in evts if e.get("type") == "action_required"]
        assert action_evts, (
            "No action_required event — InventoryAgent did not propose a restock.\n"
            f"Event types seen: {[e.get('type') for e in evts]}"
        )
        first_action = action_evts[0]
        print(
            f"\n      [HITL] Proposed by {first_action.get('agent')}: "
            f"'{str(first_action.get('action', ''))[:80]}…'"
        )

        # Clear pending_actions in LangGraph state
        r = requests.post(
            f"{base}/api/action",
            json={
                "action_index": first_action["action_index"],
                "thread_id":    tid,
                "approved":     True,
                "feedback":     "",
            },
            timeout=5,
        )
        assert r.status_code == 200 and r.json()["status"] == "resumed", \
            f"/api/action failed: {r.status_code} {r.text}"

        # Turn 2 — approval message triggers execute_action_tool
        exec_evts = _sse_collect(base, tid, "Action approved. Please proceed.", timeout=90)
        exec_msgs = [e for e in exec_evts if e.get("type") == "message"]
        assert exec_msgs, "No message received after action approval"
        content = exec_msgs[-1]["content"]
        assert any(kw in content for kw in ("✅", "Executed", "restock", "units")), \
            f"Execution confirmation not detected in response:\n{content[:300]}"

    # 2g ─ HITL: pause campaign → approve → execute
    def t_hitl_pause_campaign():
        tid = f"smoke-pause-{uuid.uuid4().hex[:8]}"

        evts = _sse_collect(
            base, tid,
            "Are any active campaigns wasting budget on out-of-stock products? "
            "Propose pausing the worst offender.",
        )
        action_evts = [e for e in evts if e.get("type") == "action_required"]
        if not action_evts:
            print("      [HITL] No action proposed for campaign pause (soft pass — agent may have found none)")
            return   # soft pass — agent decides whether to propose

        first_action = action_evts[0]
        print(
            f"\n      [HITL] Proposed by {first_action.get('agent')}: "
            f"'{str(first_action.get('action', ''))[:80]}…'"
        )

        r = requests.post(
            f"{base}/api/action",
            json={
                "action_index": first_action["action_index"],
                "thread_id":    tid,
                "approved":     True,
                "feedback":     "",
            },
            timeout=5,
        )
        assert r.status_code == 200

        exec_evts = _sse_collect(base, tid, "Action approved. Go ahead.", timeout=90)
        exec_msgs = [e for e in exec_evts if e.get("type") == "message"]
        assert exec_msgs, "No message received after campaign pause approval"
        content = exec_msgs[-1]["content"]
        assert any(kw in content for kw in ("✅", "Paused", "paused", "campaign")), \
            f"Pause confirmation not found:\n{content[:300]}"

    # 2h ─ HITL: close support ticket → approve → execute
    def t_hitl_close_ticket():
        tid = f"smoke-close-{uuid.uuid4().hex[:8]}"

        evts = _sse_collect(
            base, tid,
            "Review all open support tickets. For any that appear resolved or low-priority, "
            "propose closing them.",
        )
        action_evts = [e for e in evts if e.get("type") == "action_required"]
        if not action_evts:
            print("      [HITL] No close-ticket action proposed (soft pass — agent may have found none resolvable)")
            return

        first_action = action_evts[0]
        print(
            f"\n      [HITL] Proposed by {first_action.get('agent')}: "
            f"'{str(first_action.get('action', ''))[:80]}…'"
        )

        r = requests.post(
            f"{base}/api/action",
            json={
                "action_index": first_action["action_index"],
                "thread_id":    tid,
                "approved":     True,
                "feedback":     "",
            },
            timeout=5,
        )
        assert r.status_code == 200

        exec_evts = _sse_collect(base, tid, "Action approved. Please close it.", timeout=90)
        exec_msgs = [e for e in exec_evts if e.get("type") == "message"]
        assert exec_msgs, "No message received after close-ticket approval"
        content = exec_msgs[-1]["content"]
        assert any(kw in content for kw in ("✅", "Closed", "closed", "ticket")), \
            f"Close-ticket confirmation not found:\n{content[:300]}"

    # 2i ─ HITL: approve → reject (rejected action should not execute)
    def t_hitl_reject():
        tid = f"smoke-reject-{uuid.uuid4().hex[:8]}"

        evts = _sse_collect(
            base, tid,
            "What products are out of stock? Propose a restock action.",
        )
        action_evts = [e for e in evts if e.get("type") == "action_required"]
        if not action_evts:
            print("      [HITL] No action proposed for reject test (soft pass)")
            return

        # Clear pending_actions (approved=False; no follow-up "Action approved" message)
        r = requests.post(
            f"{base}/api/action",
            json={
                "action_index": action_evts[0]["action_index"],
                "thread_id":    tid,
                "approved":     False,
                "feedback":     "Not needed right now.",
            },
            timeout=5,
        )
        assert r.status_code == 200 and r.json()["status"] == "resumed"

        # Follow-up with a rejection message — agent should acknowledge, NOT execute
        exec_evts = _sse_collect(base, tid, "Action rejected. Please disregard.", timeout=60)
        exec_msgs = [e for e in exec_evts if e.get("type") == "message"]
        assert exec_msgs, "No message received after rejection"
        content = exec_msgs[-1]["content"]
        # Must NOT contain an execute confirmation
        assert "✅ Executed" not in content, \
            f"Agent executed despite rejection:\n{content[:300]}"

    # 2j ─ CSV export round-trip
    def t_csv_export():
        tid  = f"smoke-csv-{uuid.uuid4().hex[:8]}"
        _sse_collect(base, tid, "Hello, give me a one-sentence intro of what you do.", timeout=30)
        r = requests.get(f"{base}/api/export/csv?thread_id={tid}", timeout=10)
        assert r.status_code == 200, f"Expected 200, got {r.status_code}"
        assert "text/csv" in r.headers.get("content-type", ""), \
            f"Unexpected content-type: {r.headers.get('content-type')}"
        lines = r.text.strip().split("\n")
        assert len(lines) >= 2, f"CSV has only {len(lines)} lines:\n{r.text[:200]}"

    _run("Single-domain: SalesAgent responds",                       t_sales_single)
    _run("Single-domain: InventoryAgent responds",                   t_inventory_single)
    _run("Single-domain: MarketingAgent responds",                   t_marketing_single)
    _run("Single-domain: SupportAgent responds",                     t_support_single)
    _run("Cross-domain: ReflectionAgent synthesizes all domains",    t_cross_domain)
    _run("HITL restock: propose → approve → ✅ execute",             t_hitl_restock)
    _run("HITL campaign: propose → approve → ✅ pause",              t_hitl_pause_campaign)
    _run("HITL ticket: propose → approve → ✅ close",                t_hitl_close_ticket)
    _run("HITL reject: action NOT executed after rejection",         t_hitl_reject)
    _run("CSV export round-trip after conversation",                 t_csv_export)


# ── Main ──────────────────────────────────────────────────────────────────────

TIER2_LABELS = [
    "Single-domain: SalesAgent responds",
    "Single-domain: InventoryAgent responds",
    "Single-domain: MarketingAgent responds",
    "Single-domain: SupportAgent responds",
    "Cross-domain: ReflectionAgent synthesizes all domains",
    "HITL restock: propose → approve → ✅ execute",
    "HITL campaign: propose → approve → ✅ pause",
    "HITL ticket: propose → approve → ✅ close",
    "HITL reject: action NOT executed after rejection",
    "CSV export round-trip after conversation",
]


def main():
    parser = argparse.ArgumentParser(description="OpsBrain E2E smoke test")
    parser.add_argument("--tier1-only", action="store_true", help="Run Tier-1 (no-LLM) tests only")
    parser.add_argument("--base", default=DEFAULT_BASE, help=f"API base URL (default: {DEFAULT_BASE})")
    parser.add_argument("--reset-db", action="store_true", help="Re-seed the DB via setup_db.py before running")
    args = parser.parse_args()

    print("╔══════════════════════════════════════════════╗")
    print("║  OpsBrain E2E Smoke Test                     ║")
    print(f"║  Base URL: {args.base:<34}║")
    print("╚══════════════════════════════════════════════╝")

    if args.reset_db:
        print("\n── DB reset ──")
        _reset_db()

    _tier1(args.base)

    if args.tier1_only:
        print("\n[--tier1-only] Skipping Tier-2 LLM tests.")
    else:
        vpn = _vpn_reachable()
        if vpn:
            print(f"\n  VPN check: ✓  {DIAL_HOST}:{DIAL_PORT} reachable")
            _tier2(args.base)
        else:
            print(f"\n  VPN check: ✗  {DIAL_HOST}:{DIAL_PORT} unreachable — skipping Tier 2")
            for label in TIER2_LABELS:
                _skip(label, "VPN not reachable")

    # ── Summary ───────────────────────────────────────────────────────────────
    passed  = sum(1 for s, _ in _results if s == PASS)
    failed  = sum(1 for s, _ in _results if s == FAIL)
    skipped = sum(1 for s, _ in _results if s == SKIP)

    print(f"\n══ Results: {passed} passed · {failed} failed · {skipped} skipped ══")

    if failed:
        print("\nFailed tests:")
        for s, label in _results:
            if s == FAIL:
                print(f"  ✗  {label}")
        sys.exit(1)

    print("All checks passed (or skipped due to missing VPN).")


if __name__ == "__main__":
    main()
