import React, { useState } from 'react';
import { Plus, MessageSquare, Trash2, Download, Sparkles, Sun, Moon, X } from 'lucide-react';
import { IBtn } from './InputArea';
import type { C } from '../theme';
import type { ChatSession } from '../types';
import { groupSessionsByDate } from '../utils';

// ── New chat button ───────────────────────────────────────────────────────────
function NewChatBtn({ C: colors, onClick }: { C: C; onClick: () => void }) {
  const [hov, setHov] = useState(false);
  return (
    <button onClick={onClick} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '0 12px', height: 36, borderRadius: 8, border: `1px solid ${colors.border}`, background: hov ? colors.hoverBg : colors.white, cursor: 'pointer', fontSize: 13, fontWeight: 600, color: colors.text, transition: 'background 0.12s' }}>
      <Plus size={14} color={colors.brand} />
      New chat
    </button>
  );
}

// ── Sidebar item ──────────────────────────────────────────────────────────────
function SidebarItem({ label, active, C: colors, onClick, onDelete }: {
  label: string; active: boolean; C: C; onClick: () => void; onDelete: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <div onClick={onClick} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 8px', borderRadius: 7, cursor: 'pointer', fontSize: 13, color: active ? colors.text : colors.textSub, background: active ? colors.hoverBg : hov ? colors.hoverBg + 'aa' : 'transparent', transition: 'background 0.1s, color 0.1s', fontWeight: active ? 500 : 400 }}>
      <MessageSquare size={13} style={{ flexShrink: 0, color: active ? colors.brand : undefined }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{label}</span>
      <button title="Delete conversation" onClick={e => { e.stopPropagation(); onDelete(); }}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: 5, border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, opacity: hov ? 1 : 0, transition: 'opacity 0.1s', color: colors.textMuted, flexShrink: 0 }}
        onMouseEnter={e => (e.currentTarget.style.color = '#e05050')}
        onMouseLeave={e => (e.currentTarget.style.color = colors.textMuted)}>
        <Trash2 size={12} />
      </button>
    </div>
  );
}

// ── Sidebar ───────────────────────────────────────────────────────────────────
export interface SidebarProps {
  C: C;
  darkMode: boolean;
  sidebarWidth: number;
  threadId: string;
  sessions: ChatSession[];
  onNewChat: () => void;
  onRestoreSession: (s: ChatSession) => void;
  onDeleteSession: (id: string) => void;
  onClose: () => void;
  onToggleDark: () => void;
  onResize: (e: React.MouseEvent) => void;
}

export function Sidebar({
  C: colors, darkMode, sidebarWidth, threadId,
  sessions, onNewChat, onRestoreSession, onDeleteSession, onClose, onToggleDark, onResize,
}: SidebarProps) {
  return (
    <aside style={{ position: 'relative', display: 'flex', flexDirection: 'column', width: sidebarWidth, flexShrink: 0, background: colors.sidebarBg, borderRight: `1px solid ${colors.border}` }}>
      {/* Brand row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '14px 14px 10px', flexShrink: 0 }}>
        <div style={{ width: 30, height: 30, borderRadius: 10, background: colors.brand, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: `0 2px 8px ${colors.brand}55` }}>
          <Sparkles size={14} color="#fff" />
        </div>
        <span style={{ fontWeight: 700, fontSize: 14.5, letterSpacing: '-0.02em', color: colors.text, flex: 1, overflow: 'hidden', whiteSpace: 'nowrap' }}>OpsBrain</span>
        <IBtn icon={darkMode ? Sun : Moon} title={darkMode ? 'Light mode' : 'Dark mode'} onClick={onToggleDark} color={colors.textMuted} />
        <IBtn icon={X} title="Close sidebar" onClick={onClose} color={colors.textMuted} />
      </div>

      {/* New chat */}
      <div style={{ padding: '0 10px 10px' }}>
        <NewChatBtn C={colors} onClick={onNewChat} />
      </div>

      {/* History */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 6px' }}>
        {sessions.length === 0
          ? <p style={{ fontSize: 12, color: colors.textMuted, padding: '8px 8px', margin: 0, lineHeight: 1.5 }}>No conversations yet</p>
          : groupSessionsByDate(sessions).map(group => (
            <div key={group.label}>
              <div style={{ fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.09em', color: colors.textMuted, padding: '10px 8px 3px' }}>{group.label}</div>
              {group.items.map(s => (
                <SidebarItem key={s.id} label={s.label} active={s.id === threadId} C={colors}
                  onClick={() => onRestoreSession(s)} onDelete={() => onDeleteSession(s.id)} />
              ))}
            </div>
          ))
        }
      </div>

      {/* Footer */}
      <div style={{ padding: '8px 10px 12px', borderTop: `1px solid ${colors.border}`, flexShrink: 0 }}>
        <button onClick={() => window.open(`/api/export/csv?thread_id=${threadId}`, '_blank')}
          style={{ display: 'flex', alignItems: 'center', gap: 7, width: '100%', padding: '7px 8px', borderRadius: 7, background: 'transparent', fontSize: 12.5, color: colors.textSub, border: 'none', cursor: 'pointer', justifyContent: 'flex-start' }}
          onMouseEnter={e => (e.currentTarget.style.background = colors.hoverBg)}
          onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
          <Download size={13} /> Export conversation
        </button>
      </div>

      {/* Resize handle */}
      <div title="Drag to resize" style={{ position: 'absolute', right: -2, top: 0, bottom: 0, width: 5, cursor: 'col-resize', zIndex: 20 }} onMouseDown={onResize}>
        <div style={{ position: 'absolute', left: 2, top: 0, bottom: 0, width: 1, background: colors.border, transition: 'background 0.15s' }}
          onMouseEnter={e => ((e.currentTarget as HTMLDivElement).style.background = colors.brand)}
          onMouseLeave={e => ((e.currentTarget as HTMLDivElement).style.background = colors.border)}
        />
      </div>
    </aside>
  );
}
