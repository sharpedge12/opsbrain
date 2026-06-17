import {
  TrendingUp, Package, Megaphone, ShieldAlert, Brain, GitBranch, Sparkles,
  Database, FileText, Zap,
} from 'lucide-react';
import type React from 'react';

// ── Agent metadata ────────────────────────────────────────────────────────────
export const AGENT_META: Record<string, { color: string; bg: string; short: string; Icon: React.ElementType }> = {
  Supervisor:       { color: '#71717a', bg: '#f4f4f5', short: 'Router',     Icon: GitBranch   },
  SalesAgent:       { color: '#059669', bg: '#d1fae5', short: 'Sales',      Icon: TrendingUp  },
  InventoryAgent:   { color: '#2563eb', bg: '#dbeafe', short: 'Inventory',  Icon: Package     },
  MarketingAgent:   { color: '#7c3aed', bg: '#ede9fe', short: 'Marketing',  Icon: Megaphone   },
  SupportAgent:     { color: '#d97706', bg: '#fef3c7', short: 'Support',    Icon: ShieldAlert },
  MemoryAgent:      { color: '#0d9488', bg: '#ccfbf1', short: 'Memory',     Icon: Brain       },
  ReflectionAgent:  { color: '#e11d48', bg: '#ffe4e6', short: 'Synthesis',  Icon: Sparkles    },
};

// ── Tool metadata ─────────────────────────────────────────────────────────────
export const TOOL_META: Record<string, { Icon: React.ElementType; label: string; color: string }> = {
  query_sqlite_tool:          { Icon: Database, label: 'DB query',        color: '#2563eb' },
  search_policies_tool:       { Icon: FileText, label: 'Policy lookup',   color: '#7c3aed' },
  search_past_incidents_tool: { Icon: Brain,    label: 'Incident search', color: '#0d9488' },
  store_incident_tool:        { Icon: Brain,    label: 'Store incident',  color: '#0d9488' },
  propose_action_tool:        { Icon: Zap,      label: 'Action proposed', color: '#d97706' },
};

export const CHART_COLORS = ['#d97757','#059669','#2563eb','#7c3aed','#d97706','#0d9488','#e11d48'];

// ── Local-storage keys ────────────────────────────────────────────────────────
export const LS_SESSIONS = 'opsbrain_sessions';
export const LS_DARK     = 'opsbrain_dark';
export const LS_SW       = 'opsbrain_sw';

// ── Sidebar sizing ─────────────────────────────────────────────────────────────
export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 400;
export const SIDEBAR_DEF = 264;
