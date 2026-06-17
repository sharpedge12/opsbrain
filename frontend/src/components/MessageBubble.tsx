import { useState } from 'react';
import {
  Sparkles, Paperclip, ThumbsUp, ThumbsDown, Copy, Check, RotateCcw, Pencil,
} from 'lucide-react';
import { IBtn } from './InputArea';
import { TraceCard } from './TracePanel';
import { MarkdownContent } from './SmartTable';
import type { C } from '../theme';
import type { Message } from '../types';
import { AGENT_META } from '../constants';

interface MessageBubbleProps {
  msg: Message;
  isLast: boolean;
  isTyping: boolean;
  thumbState: 'up' | 'down' | null;
  copiedId: string | null;
  C: C;
  onThumb: (id: string, val: 'up' | 'down') => void;
  onCopy: (id: string, content: string) => void;
  onRetry: (id: string) => void;
  onEdit: (msg: Message) => void;
}

export function MessageBubble({ msg, isLast, isTyping, thumbState, copiedId, C: colors, onThumb, onCopy, onRetry, onEdit }: MessageBubbleProps) {
  const [hovered, setHovered] = useState(false);

  if (msg.role === 'user') {
    return (
      <div style={{ paddingBottom: 4 }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-end', gap: 8 }}
          onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
          <div style={{ opacity: hovered ? 1 : 0, transition: 'opacity 0.15s', display: 'flex', alignItems: 'center', paddingBottom: 4 }}>
            <IBtn icon={Pencil} size={13} title="Edit and resend" onClick={() => onEdit(msg)} color={colors.textMuted} style={{ width: 26, height: 26 }} />
          </div>
          <div style={{ maxWidth: '72%', padding: '10px 15px', borderRadius: '18px 18px 5px 18px', background: colors.userBg, fontSize: 14, lineHeight: 1.65, color: colors.text, whiteSpace: 'pre-wrap', wordBreak: 'break-word', boxShadow: `0 1px 3px ${colors.shadow}` }}>
            {msg.attachments && msg.attachments.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                {msg.attachments.map(a => (
                  <span key={a.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, background: colors.sidebarBg, color: colors.textSub, border: `1px solid ${colors.border}`, borderRadius: 6, padding: '2px 8px' }}>
                    <Paperclip size={10} />{a.name}
                  </span>
                ))}
              </div>
            )}
            {msg.display ?? msg.content}
          </div>
        </div>
      </div>
    );
  }

  // assistant
  return (
    <div>
      <div onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
        style={{ display: 'flex', gap: 12, paddingTop: 8 }}>
        {/* Avatar */}
        <div style={{ width: 30, height: 30, borderRadius: 10, background: colors.sidebarBg, border: `1px solid ${colors.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
          <Sparkles size={13} color={colors.brand} />
        </div>
        <div style={{ flex: 1, minWidth: 0, paddingBottom: 4 }}>
          {/* Agent label */}
          {msg.sender && msg.sender !== 'Supervisor' && (() => {
            const m = AGENT_META[msg.sender];
            return m ? (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginBottom: 7, padding: '3px 9px', borderRadius: 99, background: `${m.color}15`, border: `1px solid ${m.color}30` }}>
                <m.Icon size={10} color={m.color} />
                <span style={{ fontSize: 11, fontWeight: 700, color: m.color, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{m.short}</span>
              </div>
            ) : (
              <div style={{ fontSize: 11, fontWeight: 700, color: colors.textMuted, marginBottom: 5, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{msg.sender}</div>
            );
          })()}

          <MarkdownContent content={msg.content} C={colors} />

          {/* Action bar */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 2, marginTop: 6, opacity: hovered && !isTyping ? 1 : 0, transition: 'opacity 0.15s', pointerEvents: hovered && !isTyping ? 'auto' : 'none', color: colors.textMuted }}>
            <IBtn icon={ThumbsUp} size={13} title="Good response" active={thumbState === 'up'}
              onClick={() => onThumb(msg.id, 'up')} color={thumbState === 'up' ? colors.brand : colors.textMuted} />
            <IBtn icon={ThumbsDown} size={13} title="Bad response" active={thumbState === 'down'}
              onClick={() => onThumb(msg.id, 'down')} color={thumbState === 'down' ? '#e05050' : colors.textMuted} />
            <IBtn icon={copiedId === msg.id ? Check : Copy} size={13} title={copiedId === msg.id ? 'Copied!' : 'Copy'}
              onClick={() => onCopy(msg.id, msg.content)} color={copiedId === msg.id ? '#4caf50' : colors.textMuted} />
            {isLast && (
              <IBtn icon={RotateCcw} size={13} title="Regenerate response" onClick={() => onRetry(msg.id)} color={colors.textMuted} />
            )}
          </div>
        </div>
      </div>

      {/* Trace card */}
      {msg.steps && msg.steps.length > 0 && (
        <div style={{ marginLeft: 42, marginBottom: 4 }}>
          <TraceCard steps={msg.steps} C={colors} defaultOpen={isLast} />
        </div>
      )}
    </div>
  );
}
