import React, { useState } from 'react';
import { Check, GitBranch, Sparkles, ArrowRight, Zap, ChevronDown, ChevronRight } from 'lucide-react';
import type { C } from '../theme';
import type { StepEvent } from '../types';
import { AGENT_META, TOOL_META } from '../constants';

// ── Tool badge with count ─────────────────────────────────────────────────────
export function ToolBadge({ tool, count, C: colors, delay = 0 }: {
  tool: string; count: number; C: C; delay?: number;
}) {
  const tm    = TOOL_META[tool];
  const TIcon = tm?.Icon ?? Zap;
  const color = tm?.color ?? colors.brand;
  return (
    <span className="ops-fade-up" style={{
      animationDelay: `${delay}s`,
      display: 'inline-flex', alignItems: 'center', gap: 5,
      fontSize: 11.5, padding: '4px 11px', borderRadius: 99, fontWeight: 600,
      background: `${color}14`, color, border: `1px solid ${color}30`,
    }}>
      <TIcon size={10} />
      {tm?.label ?? tool}
      {count > 1 && (
        <span style={{
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
          background: color, color: '#fff',
          fontSize: 9, fontWeight: 800, minWidth: 16, height: 16,
          borderRadius: 99, paddingInline: 3, marginLeft: 1,
        }}>{count}</span>
      )}
    </span>
  );
}

// ── Pipeline pill ─────────────────────────────────────────────────────────────
export function PipelinePill({ label, Icon, color, status, C: colors }: {
  label: string; Icon: React.ElementType; color: string;
  status: 'done' | 'active' | 'pending'; C: C;
}) {
  const isActive  = status === 'active';
  const isDone    = status === 'done';
  const isPending = status === 'pending';
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 4,
      fontSize: 11, fontWeight: 700, padding: '3px 10px', borderRadius: 99,
      background:  isDone    ? `${color}18` : isPending ? colors.sidebarBg : `${color}28`,
      color:       isPending ? colors.textMuted  : color,
      border:      `1.5px solid ${isDone || isActive ? color + '55' : colors.border}`,
      transition: 'all 0.2s',
    }}>
      {isDone    && <Check size={8} />}
      {isActive  && <Icon size={9} style={{ animation: 'opsPulse 1s ease-in-out infinite' }} />}
      {isPending && <Icon size={9} style={{ opacity: 0.4 }} />}
      {label}
    </span>
  );
}

// ── Live step row ─────────────────────────────────────────────────────────────
function LiveStepRow({ step, isLast, C: colors }: { step: StepEvent; isLast: boolean; C: C }) {
  const meta     = AGENT_META[step.agent];
  if (!meta) return null;
  const isRouter = step.agent === 'Supervisor';
  const isDone   = isRouter && step.next === 'END';
  const routeTo  = isRouter && step.next && step.next !== 'END' ? AGENT_META[step.next] : null;
  const toolCounts = step.tools.reduce<Record<string, number>>((acc, t) => {
    acc[t] = (acc[t] ?? 0) + 1; return acc;
  }, {});
  const label = isDone ? 'Complete' : routeTo ? `→ ${routeTo.short}` : meta.short;
  const labelColor = isDone ? '#16a34a' : meta.color;

  return (
    <div className="ops-fade-up" style={{ display: 'flex', gap: 12, marginBottom: isLast ? 0 : 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 28, flexShrink: 0 }}>
        <div style={{
          width: 28, height: 28, borderRadius: 8, flexShrink: 0,
          background: isDone ? '#dcfce7' : isLast ? `${meta.color}22` : `${meta.color}12`,
          border: `1.5px solid ${isDone ? '#16a34a55' : isLast ? meta.color + '70' : meta.color + '28'}`,
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          boxShadow: isLast && !isDone ? `0 0 0 3px ${meta.color}15` : 'none',
        }}>
          {isDone ? <Check size={13} color="#16a34a" />
            : isRouter ? <GitBranch size={12} color={meta.color} />
            : <meta.Icon size={12} color={meta.color} />}
        </div>
        {!isLast && (
          <div style={{
            width: 1.5, flex: 1, minHeight: 12, margin: '4px 0',
            background: `linear-gradient(to bottom, ${meta.color}50, ${colors.border})`,
            borderRadius: 99,
          }} />
        )}
      </div>
      <div style={{ flex: 1, paddingTop: 4 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: Object.keys(toolCounts).length > 0 ? 8 : 0 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: labelColor }}>{label}</span>
          {isLast && !isDone && (
            <span className="ops-pulse-dot" style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: meta.color }} />
          )}
        </div>
        {Object.keys(toolCounts).length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {Object.entries(toolCounts).map(([tool, count], ti) => (
              <ToolBadge key={tool} tool={tool} count={count} C={colors} delay={ti * 0.07} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Live Trace (streaming) ────────────────────────────────────────────────────
export function LiveTrace({ steps, C: colors }: { steps: StepEvent[]; C: C }) {
  const routeStep   = steps.find(s => s.agent === 'Supervisor' && s.next && s.next !== 'END');
  const agentStep   = steps.find(s => s.agent !== 'Supervisor');
  const isDone      = steps.some(s => s.agent === 'Supervisor' && s.next === 'END');
  const targetAgent = routeStep?.next ?? null;
  const targetMeta  = targetAgent ? AGENT_META[targetAgent] : null;
  const workMeta    = agentStep   ? AGENT_META[agentStep.agent] : null;
  const accentColor = workMeta?.color ?? targetMeta?.color ?? colors.brand;

  const phase: 'thinking' | 'routing' | 'working' | 'done' =
    isDone ? 'done' : agentStep ? 'working' : routeStep ? 'routing' : 'thinking';
  const phaseLabel: Record<typeof phase, string> = {
    thinking: 'Analyzing request…',
    routing:  `Routing to ${targetMeta?.short ?? 'agent'}…`,
    working:  `${workMeta?.short ?? 'Agent'} is researching…`,
    done:     'Composing response…',
  };

  return (
    <div style={{ border: `1px solid ${colors.border}`, borderRadius: 16, overflow: 'hidden', background: colors.white, boxShadow: `0 4px 24px ${colors.shadow}` }}>
      <div style={{ padding: '16px 20px', background: `linear-gradient(135deg, ${accentColor}10 0%, ${accentColor}03 50%, transparent 100%)`, borderBottom: steps.length > 0 ? `1px solid ${colors.border}` : 'none' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={{ position: 'relative', flexShrink: 0 }}>
            {!isDone && (
              <div style={{ position: 'absolute', inset: -5, borderRadius: '50%', border: `2px solid ${accentColor}35`, animation: 'opsRipple 2s ease-out infinite', pointerEvents: 'none' }} />
            )}
            <div style={{ width: 44, height: 44, borderRadius: 14, position: 'relative', zIndex: 1, background: isDone ? '#dcfce7' : `${accentColor}18`, border: `2px solid ${isDone ? '#16a34a55' : accentColor + '45'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 4px 16px ${isDone ? '#16a34a20' : accentColor + '28'}` }}>
              {isDone ? <Check size={20} color="#16a34a" />
                : phase === 'thinking' ? <Sparkles size={18} color={accentColor} className="ops-pulse-dot" />
                : workMeta ? <workMeta.Icon size={18} color={accentColor} />
                : <GitBranch size={18} color={accentColor} />}
            </div>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontSize: 14.5, fontWeight: 700, color: colors.text }}>{phaseLabel[phase]}</span>
              {!isDone && (
                <div style={{ display: 'flex', gap: 3, alignItems: 'center' }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ width: 4, height: 4, borderRadius: '50%', background: accentColor, animation: `opsTypingDot 1.4s ease-in-out ${i * 0.18}s infinite` }} />
                  ))}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <PipelinePill label="Router" Icon={GitBranch} color={AGENT_META.Supervisor.color}
                status={phase === 'thinking' ? 'active' : 'done'} C={colors} />
              {targetMeta && (
                <>
                  <ArrowRight size={11} color={colors.textMuted} />
                  <PipelinePill label={targetMeta.short} Icon={targetMeta.Icon} color={targetMeta.color}
                    status={isDone ? 'done' : workMeta ? 'active' : 'pending'} C={colors} />
                </>
              )}
              {isDone && (
                <>
                  <ArrowRight size={11} color={colors.textMuted} />
                  <PipelinePill label="Done" Icon={Check} color="#16a34a" status="done" C={colors} />
                </>
              )}
            </div>
          </div>
        </div>
        {phase === 'thinking' && (
          <div style={{ marginTop: 14, height: 2, borderRadius: 99, background: colors.border, overflow: 'hidden' }}>
            <div style={{ height: '100%', width: '40%', borderRadius: 99, background: `linear-gradient(90deg, transparent, ${accentColor}, transparent)`, animation: 'opsScan 1.8s ease-in-out infinite' }} />
          </div>
        )}
      </div>
      {steps.length > 0 && (
        <div style={{ padding: '16px 20px 14px' }}>
          {steps.map((s, idx) => (
            <LiveStepRow key={s.id} step={s} isLast={idx === steps.length - 1} C={colors} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Trace step (inside expanded TraceCard) ────────────────────────────────────
function TraceStep({ step, idx, isLast, C: colors }: { step: StepEvent; idx: number; isLast: boolean; C: C }) {
  const meta     = AGENT_META[step.agent];
  if (!meta) return null;
  const isRouter = step.agent === 'Supervisor';
  const isDone   = isRouter && step.next === 'END';
  const routeTo  = isRouter && step.next && step.next !== 'END' ? AGENT_META[step.next] : null;
  const toolCounts = step.tools.reduce<Record<string, number>>((acc, t) => { acc[t] = (acc[t] ?? 0) + 1; return acc; }, {});

  const title = isDone ? 'Task Complete' : routeTo ? `Routing → ${routeTo.short}` : `${meta.short} Agent`;
  const desc  = isDone
    ? 'Analysis finished — composing final response.'
    : routeTo
      ? `Supervisor analyzed the request and delegated to the ${routeTo.short} agent.`
      : step.tools.length === 0
        ? 'Agent processed the context and generated a response.'
        : `Ran ${step.tools.length} tool call${step.tools.length !== 1 ? 's' : ''} to gather live data.`;

  return (
    <div style={{ display: 'flex', gap: 16 }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 38, flexShrink: 0 }}>
        <div style={{ width: 38, height: 38, borderRadius: 11, flexShrink: 0, background: isDone ? '#dcfce7' : `${meta.color}18`, border: `2px solid ${isDone ? '#16a34a55' : meta.color + '45'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: `0 2px 10px ${isDone ? '#16a34a18' : meta.color + '20'}` }}>
          {isDone ? <Check size={16} color="#16a34a" /> : isRouter ? <GitBranch size={15} color={meta.color} /> : <meta.Icon size={15} color={meta.color} />}
        </div>
        {!isLast && <div style={{ width: 2, flex: 1, minHeight: 18, margin: '5px 0', background: `linear-gradient(to bottom, ${meta.color}55, ${colors.border})`, borderRadius: 99 }} />}
      </div>
      <div style={{ flex: 1, paddingBottom: isLast ? 0 : 20, paddingTop: 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: isDone ? '#16a34a' : meta.color }}>{title}</span>
          <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 7px', borderRadius: 99, background: isDone ? '#dcfce7' : `${meta.color}14`, color: isDone ? '#16a34a' : meta.color }}>step {idx + 1}</span>
        </div>
        <p style={{ fontSize: 12.5, color: colors.textSub, margin: '0 0 10px', lineHeight: 1.6 }}>{desc}</p>
        {Object.keys(toolCounts).length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {Object.entries(toolCounts).map(([tool, count], ti) => (
              <ToolBadge key={tool} tool={tool} count={count} C={colors} delay={ti * 0.05} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ── Completed Trace Card ──────────────────────────────────────────────────────
export function TraceCard({ steps, C: colors, defaultOpen = false }: { steps: StepEvent[]; C: C; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const agentSteps    = steps.filter(s => s.agent !== 'Supervisor');
  const isDone        = steps.some(s => s.agent === 'Supervisor' && s.next === 'END');
  const totalTools    = steps.reduce((n, s) => n + s.tools.length, 0);
  const allToolCounts = steps.reduce<Record<string, number>>((acc, s) => {
    s.tools.forEach(t => { acc[t] = (acc[t] ?? 0) + 1; }); return acc;
  }, {});

  return (
    <div style={{ border: `1px solid ${colors.border}`, borderRadius: 12, overflow: 'hidden', marginTop: 4 }}>
      <button onClick={() => setOpen(o => !o)} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '9px 13px', border: 'none', cursor: 'pointer', background: open ? colors.sidebarBg : colors.white, borderBottom: open ? `1px solid ${colors.border}` : 'none', transition: 'background 0.12s' }}>
        <div style={{ width: 22, height: 22, borderRadius: 7, flexShrink: 0, background: isDone ? '#dcfce7' : `${AGENT_META.Supervisor.color}15`, border: `1.5px solid ${isDone ? '#16a34a40' : AGENT_META.Supervisor.color + '30'}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {isDone ? <Check size={12} color="#16a34a" /> : <GitBranch size={11} color={AGENT_META.Supervisor.color} />}
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', minWidth: 0, overflow: 'hidden' }}>
          <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, flexShrink: 0, background: `${AGENT_META.Supervisor.color}15`, color: AGENT_META.Supervisor.color, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
            <GitBranch size={8} /> Router
          </span>
          {agentSteps.map(s => {
            const m = AGENT_META[s.agent];
            if (!m) return null;
            return (
              <React.Fragment key={s.id}>
                <ArrowRight size={9} color={colors.textMuted} style={{ flexShrink: 0 }} />
                <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, flexShrink: 0, background: `${m.color}15`, color: m.color, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <m.Icon size={8} />{m.short}
                  {s.tools.length > 0 && <span style={{ background: m.color, color: '#fff', fontSize: 8.5, fontWeight: 800, minWidth: 14, height: 14, borderRadius: 99, paddingInline: 3, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>{s.tools.length}</span>}
                </span>
              </React.Fragment>
            );
          })}
          {isDone && (
            <>
              <ArrowRight size={9} color={colors.textMuted} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 8px', borderRadius: 99, flexShrink: 0, background: '#dcfce7', color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                <Check size={8} /> Done
              </span>
            </>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0, color: colors.textMuted }}>
          {totalTools > 0 && (
            <span style={{ fontSize: 11, display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 600 }}>
              <Zap size={10} color={colors.brand} /> {totalTools} tool{totalTools !== 1 ? 's' : ''}
            </span>
          )}
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </div>
      </button>
      {open && (
        <div style={{ background: colors.bg, padding: '18px 18px 14px' }}>
          {Object.keys(allToolCounts).length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 18, padding: '10px 14px', borderRadius: 10, background: colors.sidebarBg, border: `1px solid ${colors.border}` }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: colors.textMuted, marginRight: 2 }}>Tools used:</span>
              {Object.entries(allToolCounts).map(([tool, count], ti) => (
                <ToolBadge key={tool} tool={tool} count={count} C={colors} delay={ti * 0.05} />
              ))}
            </div>
          )}
          {steps.map((s, idx) => (
            <TraceStep key={s.id} step={s} idx={idx} isLast={idx === steps.length - 1} C={colors} />
          ))}
        </div>
      )}
    </div>
  );
}
