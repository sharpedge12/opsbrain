import React, { useState, useContext } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ResponsiveContainer, BarChart, Bar, AreaChart, Area,
  PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { BarChart3, ChartPie, Table2 } from 'lucide-react';
import { ThemeContext, type C } from '../theme';
import { CHART_COLORS } from '../constants';
import { parseHastTable, parseNum, isNumericCol } from '../utils';

// ── Smart cell renderer ───────────────────────────────────────────────────────
export function SmartCell({ value, header, isFirst, C: colors }: {
  value: string; header: string; isFirst: boolean; C: C;
}) {
  const v = value.trim();

  if (/^(status|urgency|health|condition|tier|priority)$/i.test(header)) {
    const isRed    = /critical|oos|out.of.stock|urgent|immediate|high|bad|failed|loss/i.test(v);
    const isYellow = /warning|low|limited|monitor|medium|review|marginal/i.test(v);
    const isGreen  = /healthy|ok|good|active|running|excellent|normal|green/i.test(v);
    const [bg, fg] = isRed ? ['#fef2f2', '#dc2626']
      : isYellow ? ['#fefce8', '#ca8a04']
      : isGreen  ? ['#f0fdf4', '#16a34a']
      :            [colors.sidebarBg, colors.textSub];
    return (
      <span style={{
        display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12,
        fontWeight: 700, padding: '3px 9px', borderRadius: 99,
        background: bg, color: fg, border: `1px solid ${fg}22`,
      }}>
        <span style={{ fontSize: 7 }}>●</span>{v}
      </span>
    );
  }

  if (/^(efficiency|rating|quality|performance|tier)$/i.test(header)) {
    const isGood = /excellent|outstanding|great|high/i.test(v);
    const isOk   = /good|average|normal|medium/i.test(v);
    const isBad  = /poor|loss|bad|marginal|low/i.test(v);
    const color  = isGood ? '#16a34a' : isOk ? '#ca8a04' : isBad ? '#dc2626' : colors.text;
    return <span style={{ color, fontWeight: 700 }}>{v}</span>;
  }

  if (/change|delta|diff|growth|trend|variance/i.test(header) || /[▲▼]/.test(v)) {
    const isPos = /[▲+]/.test(v) || (/^[\d.]+[%$kM]?$/.test(v.replace(/[$,\s]/g, '')) && parseFloat(v.replace(/[^0-9.-]/g, '')) > 0);
    const isNeg = /▼/.test(v) || /^-[\d]/.test(v.replace(/[$,\s]/g, ''));
    const color = isPos ? '#16a34a' : isNeg ? '#dc2626' : colors.text;
    return <span style={{ color, fontWeight: 600 }}>{v}</span>;
  }

  if (isFirst) return <span style={{ fontWeight: 600, color: colors.text }}>{v}</span>;

  if (/revenue|spend|cost|price|sales|budget|amount/i.test(header)) {
    return <span style={{ fontFamily: 'ui-monospace,monospace', fontSize: 12.5, color: colors.text }}>{v}</span>;
  }

  return <>{v}</>;
}

// ── Table row with hover ──────────────────────────────────────────────────────
function TableRow({ row, headers, ri, rowsLen, C: colors }: {
  row: string[]; headers: string[]; ri: number; rowsLen: number; C: C;
}) {
  const [hov, setHov] = useState(false);
  return (
    <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ background: hov ? colors.hoverBg : 'transparent', transition: 'background 0.12s' }}>
      {headers.map((h, ci) => (
        <td key={ci} style={{
          padding: '8px 14px', fontSize: 13, color: colors.text, verticalAlign: 'top',
          borderBottom: ri < rowsLen - 1 ? `1px solid ${colors.border}` : 'none',
          lineHeight: 1.6,
        }}>
          <SmartCell value={row[ci] ?? ''} header={h} isFirst={ci === 0} C={colors} />
        </td>
      ))}
    </tr>
  );
}

// ── Chart view ────────────────────────────────────────────────────────────────
interface ChartViewProps {
  data: Record<string, unknown>[];
  numericKeys: string[];
  labelKey: string;
  isTimeSeries: boolean;
  isPie?: boolean;
  C: C;
}

function ChartView({ data, numericKeys, labelKey, isTimeSeries, isPie, C: colors }: ChartViewProps) {
  const tickStyle = { fontSize: 11, fill: colors.textMuted };
  const fmtY = (v: unknown) => {
    const n = Number(v);
    if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
    if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)}k`;
    if (Math.abs(n) >= 1) return n.toFixed(n % 1 === 0 ? 0 : 1);
    return String(n);
  };

  if (isPie) {
    const key = numericKeys[0];
    const pieData = data.map(d => ({ name: String(d[labelKey] ?? ''), value: Number(d[key] ?? 0) }));
    const total = pieData.reduce((s, d) => s + d.value, 0);
    return (
      <ResponsiveContainer width="100%" height={280}>
        <PieChart>
          <Pie data={pieData} dataKey="value" nameKey="name"
            cx="50%" cy="50%" outerRadius={100} innerRadius={38}
            paddingAngle={2} strokeWidth={0}>
            {pieData.map((_, i) => (
              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Pie>
          <Tooltip
            formatter={(v: unknown) => {
              const n = Number(v);
              const pct = total > 0 ? ((n / total) * 100).toFixed(1) : '0';
              return [`${fmtY(n)} (${pct}%)`, key];
            }}
            contentStyle={{
              background: colors.white, border: `1px solid ${colors.border}`,
              borderRadius: 10, fontSize: 12.5, color: colors.text,
              boxShadow: `0 4px 16px ${colors.shadow}`,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  const gradIds = numericKeys.map((_, i) => `opsGrad${i}`);
  const sharedElements = (
    <>
      <defs>
        {numericKeys.map((_, i) => (
          <linearGradient key={i} id={gradIds[i]} x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%"  stopColor={CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0.22} />
            <stop offset="95%" stopColor={CHART_COLORS[i % CHART_COLORS.length]} stopOpacity={0}   />
          </linearGradient>
        ))}
      </defs>
      <CartesianGrid strokeDasharray="3 3" stroke={colors.border} vertical={false} />
      <XAxis dataKey={labelKey} tick={tickStyle} tickLine={false} axisLine={false}
        interval="preserveStartEnd"
        tickFormatter={(v: string) => v.length > 11 ? v.slice(0, 10) + '…' : v}
      />
      <YAxis tick={tickStyle} tickLine={false} axisLine={false} tickFormatter={fmtY} width={44} />
      <Tooltip
        contentStyle={{
          background: colors.white, border: `1px solid ${colors.border}`,
          borderRadius: 10, fontSize: 12.5, color: colors.text,
          boxShadow: `0 4px 16px ${colors.shadow}`,
        }}
        labelStyle={{ fontWeight: 700, marginBottom: 4 }}
        formatter={(value: unknown) => fmtY(value)}
      />
      {numericKeys.length > 1 && <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8 }} />}
    </>
  );

  if (isTimeSeries) {
    return (
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          {sharedElements}
          {numericKeys.map((key, i) => (
            <Area key={key} type="monotone" dataKey={key}
              stroke={CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={2.5}
              fill={`url(#${gradIds[i]})`}
              dot={{ r: 3, fill: CHART_COLORS[i % CHART_COLORS.length], strokeWidth: 0 }}
              activeDot={{ r: 5, strokeWidth: 2, stroke: colors.white }}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }} barGap={3} barCategoryGap="28%">
        {sharedElements}
        {numericKeys.map((key, i) => (
          <Bar key={key} dataKey={key} fill={CHART_COLORS[i % CHART_COLORS.length]}
            radius={[4, 4, 0, 0]} maxBarSize={52} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

// ── Smart table ───────────────────────────────────────────────────────────────
export function SmartTable({ node, children }: { node?: Record<string, unknown>; children?: React.ReactNode }) {
  const colors = useContext(ThemeContext);
  const { headers, rows } = node ? parseHastTable(node) : { headers: [], rows: [] };
  const numericCols   = headers.map((h, i) => ({ h, i })).filter(({ h, i }) => isNumericCol(h, rows, i));
  const labelColIdx   = headers.findIndex((_h, i) => !numericCols.find(nc => nc.i === i));
  const effectiveLabelIdx = labelColIdx >= 0 ? labelColIdx : 0;
  const labelKey      = '_label';
  const isTimeSeries  = /date|day|month|week|period|time/i.test(headers[effectiveLabelIdx] ?? '');
  const canChart      = numericCols.length >= 1 && rows.length >= 2;
  const canPie        = numericCols.length === 1 && rows.length >= 2 && rows.length <= 20;

  const [view, setView] = useState<'chart' | 'pie' | 'table'>(canChart ? 'chart' : 'table');

  const chartData = canChart ? rows.map(row => {
    const entry: Record<string, unknown> = { [labelKey]: row[effectiveLabelIdx] ?? '' };
    numericCols.forEach(({ h, i }) => { entry[h] = parseNum(row[i]) ?? 0; });
    return entry;
  }) : [];

  if (headers.length === 0) {
    return (
      <div style={{ borderRadius: 10, border: `1px solid ${colors.border}`, overflow: 'hidden', marginBottom: 18 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, margin: 0 }}>
          {children}
        </table>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: 20 }}>
      {canChart && (
        <div style={{
          display: 'inline-flex', marginBottom: 10, borderRadius: 9,
          border: `1.5px solid ${colors.border}`, background: colors.sidebarBg, overflow: 'hidden',
        }}>
          {([
            ['chart', BarChart3, 'Chart'],
            ...(canPie ? [['pie', ChartPie, 'Pie']] : []),
            ['table', Table2,   'Table'],
          ] as [string, React.ElementType, string][]).map(([id, Icon, label], idx, arr) => (
            <button key={id} onClick={() => setView(id as 'chart' | 'pie' | 'table')} style={{
              display: 'flex', alignItems: 'center', gap: 5, padding: '5px 14px',
              border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, transition: 'all 0.15s',
              background: view === id ? colors.brand : 'transparent',
              color:      view === id ? '#fff' : colors.textSub,
              borderRight: idx < arr.length - 1 ? `1px solid ${colors.border}` : 'none',
            }}>
              <Icon size={11} />{label}
            </button>
          ))}
        </div>
      )}

      {view === 'chart' && canChart && (
        <div style={{ background: colors.sidebarBg, border: `1px solid ${colors.border}`, borderRadius: 12, padding: '14px 8px 6px' }}>
          <ChartView data={chartData} numericKeys={numericCols.map(nc => nc.h)}
            labelKey={labelKey} isTimeSeries={isTimeSeries} C={colors} />
        </div>
      )}

      {view === 'pie' && canPie && (
        <div style={{ background: colors.sidebarBg, border: `1px solid ${colors.border}`, borderRadius: 12, padding: '14px 8px 6px' }}>
          <ChartView data={chartData} numericKeys={numericCols.map(nc => nc.h)}
            labelKey={labelKey} isTimeSeries={false} isPie C={colors} />
        </div>
      )}

      {view === 'table' && (
        <div style={{ borderRadius: 10, border: `1px solid ${colors.border}`, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, margin: 0 }}>
            <thead>
              <tr>
                {headers.map(h => (
                  <th key={h} style={{
                    padding: '9px 14px', textAlign: 'left', fontSize: 11.5, fontWeight: 700,
                    color: colors.textSub, background: colors.sidebarBg,
                    borderBottom: `1.5px solid ${colors.border}`,
                    whiteSpace: 'nowrap', textTransform: 'uppercase', letterSpacing: '0.05em',
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <TableRow key={ri} row={row} headers={headers} ri={ri} rowsLen={rows.length} C={colors} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Fallback MD table sub-components ─────────────────────────────────────────
function MdThead({ children }: { children?: React.ReactNode }) { return <thead>{children}</thead>; }
function MdTbody({ children }: { children?: React.ReactNode }) { return <tbody>{children}</tbody>; }
function MdTr({ children }: { children?: React.ReactNode }) {
  const colors = useContext(ThemeContext);
  const [hov, setHov] = useState(false);
  return <tr onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
    style={{ background: hov ? colors.hoverBg : 'transparent', transition: 'background 0.12s' }}>{children}</tr>;
}
function MdTh({ children, style: s }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  const colors = useContext(ThemeContext);
  return <th style={{ padding: '9px 14px', textAlign: 'left', fontSize: 11.5, fontWeight: 700,
    color: colors.textSub, background: colors.sidebarBg, borderBottom: `1.5px solid ${colors.border}`,
    whiteSpace: 'nowrap', textTransform: 'uppercase', letterSpacing: '0.05em', ...s }}>{children}</th>;
}
function MdTd({ children, style: s }: { children?: React.ReactNode; style?: React.CSSProperties }) {
  const colors = useContext(ThemeContext);
  return <td style={{ padding: '8px 14px', fontSize: 13, color: colors.text,
    borderBottom: `1px solid ${colors.border}`, lineHeight: 1.55, verticalAlign: 'top', ...s }}>{children}</td>;
}

export const MD_COMPONENTS = { table: SmartTable, thead: MdThead, tbody: MdTbody, tr: MdTr, th: MdTh, td: MdTd };

// ── Markdown renderer ─────────────────────────────────────────────────────────
export function MarkdownContent({ content, C: colors }: { content: string; C: C }) {
  return (
    <ThemeContext.Provider value={colors}>
      <div
        className="prose prose-sm max-w-none prose-p:my-2 prose-p:leading-relaxed prose-headings:font-semibold prose-code:text-[#d97757] prose-code:bg-[#f3f2ee] prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-pre:bg-[#f3f2ee] prose-pre:border prose-pre:border-[#e8e6df] prose-a:text-[#d97757] prose-a:no-underline hover:prose-a:underline prose-table:m-0 prose-thead:border-0 prose-tbody:border-0 prose-tr:border-0"
        style={{ color: colors.text, fontSize: 14.5, lineHeight: 1.7 }}
      >
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={MD_COMPONENTS as never}>
          {content}
        </ReactMarkdown>
      </div>
    </ThemeContext.Provider>
  );
}
