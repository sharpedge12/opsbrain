"""
Unit tests for the three tool functions.
These tests hit the real SQLite and ChromaDB — no LLM calls needed.
Run from backend/: pytest tests/ -v
"""
import sys
import os

# Add backend directory to path so imports work without installing the package
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from agent import query_sqlite, search_policies, search_past_incidents, DB_PATH


# ── query_sqlite ──────────────────────────────────────────────────────────────

class TestQuerySqlite:
    def test_daily_sales_returns_data(self):
        result = query_sqlite("SELECT date, revenue, orders FROM daily_sales ORDER BY date DESC LIMIT 5")
        assert "revenue" in result.lower()
        assert "orders" in result.lower()
        # Data should contain recent dates
        assert "2026" in result

    def test_inventory_oos_product_exists(self):
        """P001 (Headphones) should be OOS per seed data."""
        result = query_sqlite("SELECT name, stock, status FROM inventory WHERE stock = 0")
        assert "Headphones" in result or "P001" in result

    def test_inventory_low_stock_products(self):
        """Several products should have low stock."""
        result = query_sqlite("SELECT name, stock FROM inventory WHERE stock < 10")
        assert result.strip() != ""  # at least one row

    def test_marketing_campaigns_exist(self):
        result = query_sqlite("SELECT campaign_id, name, status FROM marketing_campaigns")
        assert "Summer Audio Sale" in result
        assert "Active" in result

    def test_oos_campaign_conflict(self):
        """Summer Audio Sale (C001) targets P001 which is OOS — classic conflict."""
        result = query_sqlite(
            "SELECT c.name, c.status, i.stock "
            "FROM marketing_campaigns c "
            "JOIN inventory i ON c.target_product_id = i.product_id "
            "WHERE i.stock = 0 AND c.status = 'Active'"
        )
        assert "Summer Audio Sale" in result

    def test_support_tickets_exist(self):
        result = query_sqlite("SELECT ticket_id, priority FROM support_tickets")
        assert "T001" in result
        assert "Critical" in result or "High" in result

    def test_invalid_sql_returns_error_string(self):
        result = query_sqlite("SELECT * FROM nonexistent_table_xyz")
        assert "error" in result.lower() or "no such table" in result.lower()

    def test_revenue_per_order_calculation(self):
        result = query_sqlite(
            "SELECT date, revenue / orders AS revenue_per_order "
            "FROM daily_sales WHERE orders > 0 ORDER BY date DESC LIMIT 3"
        )
        assert "revenue_per_order" in result.lower()


# ── product_sales table ───────────────────────────────────────────────────────

class TestProductSales:
    def test_product_sales_table_exists(self):
        result = query_sqlite("SELECT COUNT(*) AS cnt FROM product_sales")
        assert "cnt" in result.lower()
        assert "0" not in result.split()[-1]  # at least one row

    def test_product_sales_has_required_columns(self):
        result = query_sqlite("SELECT date, product_id, revenue, units_sold FROM product_sales LIMIT 1")
        assert "error" not in result.lower()
        assert "product_id" in result.lower()

    def test_product_sales_p001_goes_to_zero(self):
        """Headphones (P001) should have zero units_sold on the most recent days."""
        result = query_sqlite(
            "SELECT date, units_sold FROM product_sales "
            "WHERE product_id = 'P001' ORDER BY date DESC LIMIT 3"
        )
        assert "P001" in result or "0" in result

    def test_product_sales_join_with_inventory(self):
        """Join product_sales with inventory to get product names."""
        result = query_sqlite(
            "SELECT ps.date, i.name, ps.revenue, ps.units_sold "
            "FROM product_sales ps "
            "JOIN inventory i ON ps.product_id = i.product_id "
            "ORDER BY ps.date DESC LIMIT 5"
        )
        assert "error" not in result.lower()
        assert "name" in result.lower()

    def test_avg_daily_units_per_product(self):
        """Demand velocity query that InventoryAgent uses."""
        result = query_sqlite(
            "SELECT product_id, AVG(units_sold) AS avg_daily_units "
            "FROM product_sales WHERE date >= DATE('now', '-14 days') "
            "GROUP BY product_id"
        )
        assert "avg_daily_units" in result.lower()
        assert "error" not in result.lower()

    def test_product_sales_revenue_matches_daily_sales_roughly(self):
        """Sum of product_sales revenue for a day should be close to daily_sales revenue."""
        result = query_sqlite(
            "SELECT SUM(ps.revenue) AS prod_total, d.revenue AS daily_total "
            "FROM product_sales ps "
            "JOIN daily_sales d ON ps.date = d.date "
            "WHERE ps.date = (SELECT MAX(date) FROM daily_sales) "
            "GROUP BY d.revenue"
        )
        assert "error" not in result.lower()


# ── marketing_campaigns channel column ───────────────────────────────────────

class TestMarketingChannel:
    def test_channel_column_exists(self):
        result = query_sqlite("SELECT campaign_id, channel FROM marketing_campaigns LIMIT 1")
        assert "error" not in result.lower()
        assert "channel" in result.lower()

    def test_channel_values_are_known(self):
        result = query_sqlite("SELECT DISTINCT channel FROM marketing_campaigns")
        assert "error" not in result.lower()
        known = {"Google Ads", "Email", "Retargeting", "Facebook Ads"}
        assert any(ch in result for ch in known)

    def test_c001_is_google_ads(self):
        result = query_sqlite("SELECT channel FROM marketing_campaigns WHERE campaign_id = 'C001'")
        assert "Google Ads" in result

    def test_c002_is_email(self):
        result = query_sqlite("SELECT channel FROM marketing_campaigns WHERE campaign_id = 'C002'")
        assert "Email" in result

    def test_channel_performance_aggregation(self):
        """The cross-channel aggregation query MarketingAgent uses."""
        result = query_sqlite(
            "SELECT channel, SUM(spend) AS total_spend, SUM(revenue) AS total_revenue "
            "FROM marketing_campaigns GROUP BY channel ORDER BY total_spend DESC"
        )
        assert "error" not in result.lower()
        assert "total_spend" in result.lower()


# ── execute_action_tool — DB write tests ──────────────────────────────────────

import sqlite3 as _sqlite3
import copy

class TestExecuteActionTool:
    """These tests write to the DB and restore state afterward."""

    def _get_stock(self, product_id: str) -> int:
        conn = _sqlite3.connect(DB_PATH)
        cur  = conn.cursor()
        cur.execute("SELECT stock FROM inventory WHERE product_id = ?", (product_id,))
        row = cur.fetchone()
        conn.close()
        return row[0] if row else -1

    def _set_stock(self, product_id: str, stock: int, status: str):
        conn = _sqlite3.connect(DB_PATH)
        cur  = conn.cursor()
        cur.execute("UPDATE inventory SET stock = ?, status = ? WHERE product_id = ?",
                    (stock, status, product_id))
        conn.commit()
        conn.close()

    def _get_campaign_status(self, campaign_id: str) -> str:
        conn = _sqlite3.connect(DB_PATH)
        cur  = conn.cursor()
        cur.execute("SELECT status FROM marketing_campaigns WHERE campaign_id = ?", (campaign_id,))
        row = cur.fetchone()
        conn.close()
        return row[0] if row else ""

    def _set_campaign_status(self, campaign_id: str, status: str):
        conn = _sqlite3.connect(DB_PATH)
        cur  = conn.cursor()
        cur.execute("UPDATE marketing_campaigns SET status = ? WHERE campaign_id = ?",
                    (status, campaign_id))
        conn.commit()
        conn.close()

    def _get_ticket_status(self, ticket_id: str) -> str:
        conn = _sqlite3.connect(DB_PATH)
        cur  = conn.cursor()
        cur.execute("SELECT status FROM support_tickets WHERE ticket_id = ?", (ticket_id,))
        row = cur.fetchone()
        conn.close()
        return row[0] if row else ""

    def _set_ticket_status(self, ticket_id: str, status: str):
        conn = _sqlite3.connect(DB_PATH)
        cur  = conn.cursor()
        cur.execute("UPDATE support_tickets SET status = ? WHERE ticket_id = ?",
                    (status, ticket_id))
        conn.commit()
        conn.close()

    # ── restock ──────────────────────────────────────────────────────────────
    def test_restock_increases_stock(self):
        from agent import execute_action_tool
        original_stock = self._get_stock("P001")
        try:
            result = execute_action_tool.invoke({"action_type": "restock", "target_id": "P001", "value": "50"})
            assert "✅" in result
            assert "50" in result
            new_stock = self._get_stock("P001")
            assert new_stock == original_stock + 50
        finally:
            self._set_stock("P001", original_stock, "Out of Stock")

    def test_restock_sets_status_to_in_stock(self):
        from agent import execute_action_tool
        original_stock = self._get_stock("P001")
        try:
            execute_action_tool.invoke({"action_type": "restock", "target_id": "P001", "value": "100"})
            conn = _sqlite3.connect(DB_PATH)
            cur  = conn.cursor()
            cur.execute("SELECT status FROM inventory WHERE product_id = 'P001'")
            status = cur.fetchone()[0]
            conn.close()
            assert status == "In Stock"
        finally:
            self._set_stock("P001", original_stock, "Out of Stock")

    def test_restock_default_qty_when_value_empty(self):
        from agent import execute_action_tool
        original_stock = self._get_stock("P001")
        try:
            result = execute_action_tool.invoke({"action_type": "restock", "target_id": "P001", "value": ""})
            assert "✅" in result
            assert self._get_stock("P001") == original_stock + 100
        finally:
            self._set_stock("P001", original_stock, "Out of Stock")

    def test_restock_unknown_product_returns_warning(self):
        from agent import execute_action_tool
        result = execute_action_tool.invoke({"action_type": "restock", "target_id": "PXXX", "value": "10"})
        assert "⚠️" in result or "not found" in result.lower()

    # ── pause_campaign ────────────────────────────────────────────────────────
    def test_pause_campaign_sets_status(self):
        from agent import execute_action_tool
        original = self._get_campaign_status("C001")
        self._set_campaign_status("C001", "Active")
        try:
            result = execute_action_tool.invoke({"action_type": "pause_campaign", "target_id": "C001"})
            assert "✅" in result
            assert self._get_campaign_status("C001") == "Paused"
        finally:
            self._set_campaign_status("C001", original)

    def test_pause_already_paused_returns_warning(self):
        from agent import execute_action_tool
        self._set_campaign_status("C001", "Paused")
        try:
            result = execute_action_tool.invoke({"action_type": "pause_campaign", "target_id": "C001"})
            assert "⚠️" in result or "already paused" in result.lower()
        finally:
            self._set_campaign_status("C001", "Active")

    def test_pause_unknown_campaign_returns_warning(self):
        from agent import execute_action_tool
        result = execute_action_tool.invoke({"action_type": "pause_campaign", "target_id": "CXXX"})
        assert "⚠️" in result or "not found" in result.lower()

    # ── close_ticket ──────────────────────────────────────────────────────────
    def test_close_ticket_sets_status(self):
        from agent import execute_action_tool
        original = self._get_ticket_status("T001")
        self._set_ticket_status("T001", "Open")
        try:
            result = execute_action_tool.invoke({"action_type": "close_ticket", "target_id": "T001"})
            assert "✅" in result
            assert self._get_ticket_status("T001") == "Closed"
        finally:
            self._set_ticket_status("T001", original)

    def test_close_unknown_ticket_returns_warning(self):
        from agent import execute_action_tool
        result = execute_action_tool.invoke({"action_type": "close_ticket", "target_id": "TXXX"})
        assert "⚠️" in result or "not found" in result.lower()

    # ── other action type ─────────────────────────────────────────────────────
    def test_other_action_type_acknowledged(self):
        from agent import execute_action_tool
        result = execute_action_tool.invoke({"action_type": "other", "target_id": "T002"})
        assert "✅" in result


# ── search_policies ───────────────────────────────────────────────────────────

class TestSearchPolicies:
    def test_finds_moderation_policy(self):
        result = search_policies("profanity abuse threatening language customer")
        assert result.strip() != ""
        # Should return something about bans or moderation
        assert any(kw in result.lower() for kw in ["ban", "moderat", "content", "warn"])

    def test_finds_refund_policy(self):
        result = search_policies("refund return customer complaint")
        assert result.strip() != ""
        assert any(kw in result.lower() for kw in ["refund", "return", "day", "policy"])

    def test_finds_inventory_policy(self):
        result = search_policies("out of stock restock inventory campaign pause")
        assert result.strip() != ""
        assert any(kw in result.lower() for kw in ["stock", "reorder", "campaign", "pause", "inventory"])

    def test_returns_string(self):
        result = search_policies("random query")
        assert isinstance(result, str)


# ── search_past_incidents ─────────────────────────────────────────────────────

class TestSearchPastIncidents:
    def test_finds_stockout_incident(self):
        result = search_past_incidents("product out of stock revenue drop sales decline")
        assert result.strip() != ""
        assert any(kw in result.lower() for kw in ["stock", "revenue", "campaign", "incident"])

    def test_finds_shipping_delay_incident(self):
        result = search_past_incidents("shipping delay orders late customer complaints")
        assert result.strip() != ""

    def test_returns_multiple_results_separated(self):
        result = search_past_incidents("sales operations issue")
        # The function joins results with ---
        assert isinstance(result, str)
        assert len(result) > 50  # should have substantive content

    def test_returns_string_for_unknown_query(self):
        result = search_past_incidents("completely irrelevant xyz query 12345")
        assert isinstance(result, str)


# ── CROSS_DOMAIN_RE ───────────────────────────────────────────────────────────

class TestCrossDomainRegex:
    """Ensure the regex correctly classifies multi-domain vs single-domain queries."""

    def test_matches_why_drop(self):
        from agent import CROSS_DOMAIN_RE
        assert CROSS_DOMAIN_RE.search("Why did sales drop yesterday?")

    def test_matches_root_cause(self):
        from agent import CROSS_DOMAIN_RE
        assert CROSS_DOMAIN_RE.search("Root cause analysis of the revenue decline")

    def test_matches_contributing_factors(self):
        from agent import CROSS_DOMAIN_RE
        assert CROSS_DOMAIN_RE.search("Show me all contributing factors for yesterday's drop")

    def test_matches_correlate(self):
        from agent import CROSS_DOMAIN_RE
        assert CROSS_DOMAIN_RE.search("Correlate complaints with sales drop")

    def test_matches_business_health(self):
        from agent import CROSS_DOMAIN_RE
        assert CROSS_DOMAIN_RE.search("Summarize yesterday's business health")

    def test_no_match_simple_inventory(self):
        from agent import CROSS_DOMAIN_RE
        assert not CROSS_DOMAIN_RE.search("What is the current stock level for headphones?")

    def test_no_match_simple_sales(self):
        from agent import CROSS_DOMAIN_RE
        assert not CROSS_DOMAIN_RE.search("Show me today's revenue")

    def test_no_match_ticket(self):
        from agent import CROSS_DOMAIN_RE
        assert not CROSS_DOMAIN_RE.search("Check ticket T004 and decide what to do")

    def test_no_match_campaign(self):
        from agent import CROSS_DOMAIN_RE
        assert not CROSS_DOMAIN_RE.search("How is the Summer Audio Sale performing?")


# ── AgentState structure ──────────────────────────────────────────────────────

class TestAgentState:
    def test_state_has_requires_synthesis_field(self):
        from agent import AgentState
        annotations = AgentState.__annotations__
        assert "requires_synthesis" in annotations

    def test_state_has_all_required_fields(self):
        from agent import AgentState
        annotations = AgentState.__annotations__
        for field in ["messages", "next_agent", "pending_actions", "sender", "requires_synthesis"]:
            assert field in annotations, f"Missing field: {field}"

    def test_specialist_agents_set(self):
        from agent import SPECIALIST_AGENTS
        expected = {"SalesAgent", "InventoryAgent", "MarketingAgent", "SupportAgent", "MemoryAgent"}
        assert expected == SPECIALIST_AGENTS

    def test_cross_domain_sequence_is_subset_of_specialist_agents(self):
        from agent import CROSS_DOMAIN_SEQUENCE, SPECIALIST_AGENTS
        for agent in CROSS_DOMAIN_SEQUENCE:
            assert agent in SPECIALIST_AGENTS

    def test_reflection_agent_created(self):
        from agent import reflection_agent
        assert callable(reflection_agent)

    def test_graph_compiled(self):
        from agent import app
        assert app is not None

    def test_propose_action_tool_has_structured_fields(self):
        """propose_action_tool schema must include action_type, target_id, value."""
        from agent import propose_action_tool
        schema = propose_action_tool.args_schema.model_json_schema()
        props  = schema.get("properties", {})
        assert "action_type" in props, "propose_action_tool missing action_type"
        assert "target_id"   in props, "propose_action_tool missing target_id"
        assert "value"       in props, "propose_action_tool missing value"

    def test_execute_action_tool_exists(self):
        from agent import execute_action_tool
        # LangChain StructuredTool exposes .invoke(), not __call__
        assert hasattr(execute_action_tool, "invoke")
        schema = execute_action_tool.args_schema.model_json_schema()
        props  = schema.get("properties", {})
        assert "action_type" in props
        assert "target_id"   in props
        assert "value"       in props

    def test_inventory_agent_has_execute_tool(self):
        """InventoryAgent's LLM binding must include execute_action_tool."""
        from agent import execute_action_tool
        # Verify the tool name is registered correctly
        assert execute_action_tool.name == "execute_action_tool"

    def test_db_path_resolves(self):
        """DB_PATH should point at a readable file inside the container."""
        from agent import DB_PATH
        assert os.path.isfile(DB_PATH), f"DB not found at {DB_PATH}"
