import type { ChatSession } from './types';
import { LS_SESSIONS } from './constants';

// ── Session persistence ───────────────────────────────────────────────────────
export function loadSessions(): ChatSession[] {
  try { return JSON.parse(localStorage.getItem(LS_SESSIONS) ?? '[]'); }
  catch { return []; }
}

export function saveSessions(s: ChatSession[]) {
  try { localStorage.setItem(LS_SESSIONS, JSON.stringify(s)); }
  catch { /* quota */ }
}

// ── Date-group sessions ───────────────────────────────────────────────────────
export function groupSessionsByDate(sessions: ChatSession[]) {
  const now = new Date();
  const startOfToday  = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYest   = startOfToday - 86_400_000;
  const startOf7Days  = startOfToday - 7  * 86_400_000;
  const startOf30Days = startOfToday - 30 * 86_400_000;
  const buckets: { label: string; items: ChatSession[] }[] = [
    { label: 'Today',            items: [] },
    { label: 'Yesterday',        items: [] },
    { label: 'Previous 7 Days',  items: [] },
    { label: 'Previous 30 Days', items: [] },
    { label: 'Older',            items: [] },
  ];
  for (const s of sessions) {
    const t = s.createdAt;
    if      (t >= startOfToday)  buckets[0].items.push(s);
    else if (t >= startOfYest)   buckets[1].items.push(s);
    else if (t >= startOf7Days)  buckets[2].items.push(s);
    else if (t >= startOf30Days) buckets[3].items.push(s);
    else                         buckets[4].items.push(s);
  }
  return buckets.filter(b => b.items.length > 0);
}

// ── hast helpers for markdown table parsing ───────────────────────────────────
export function hastText(node: Record<string, unknown>): string {
  if (!node) return '';
  if (node.type === 'text') return String(node.value ?? '');
  const children = node.children as Record<string, unknown>[] | undefined;
  if (Array.isArray(children)) return children.map(hastText).join('');
  return '';
}

export function parseHastTable(node: Record<string, unknown>): { headers: string[]; rows: string[][] } {
  const headers: string[] = [];
  const rows: string[][] = [];
  const sections = node?.children as Record<string, unknown>[] | undefined;
  if (!Array.isArray(sections)) return { headers, rows };
  for (const section of sections) {
    if (section.tagName === 'thead') {
      const secChildren = section.children as Record<string, unknown>[] | undefined;
      const tr = Array.isArray(secChildren) ? secChildren.find((c) => c.tagName === 'tr') : undefined;
      if (tr) {
        const trChildren = tr.children as Record<string, unknown>[] | undefined;
        for (const cell of trChildren ?? []) {
          if (cell.tagName === 'th') headers.push(hastText(cell).trim());
        }
      }
    }
    if (section.tagName === 'tbody') {
      const secChildren = section.children as Record<string, unknown>[] | undefined;
      for (const tr of secChildren ?? []) {
        if (tr.tagName !== 'tr') continue;
        const row: string[] = [];
        const trChildren = tr.children as Record<string, unknown>[] | undefined;
        for (const cell of trChildren ?? []) {
          if (cell.tagName === 'td') row.push(hastText(cell).trim());
        }
        if (row.length > 0) rows.push(row);
      }
    }
  }
  return { headers, rows };
}

export function parseNum(s: string): number | null {
  if (!s) return null;
  const cleaned = s.replace(/[$,▲▼×x%+\s]/g, '').replace(/\((.+)\)/, '-$1');
  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

export function isNumericCol(header: string, rows: string[][], idx: number): boolean {
  if (/status|type|name|description|issue|note|agent|campaign|product|metric|period|date|category|efficiency|urgency/i.test(header)) return false;
  const vals = rows.map(r => r[idx] ?? '');
  const numCount = vals.filter(v => v !== '' && parseNum(v) !== null).length;
  return numCount >= Math.max(1, vals.length * 0.6);
}
