import { useState } from 'react';
import { Send, FileText, Loader2, X, Paperclip } from 'lucide-react';
import type { C } from '../theme';
import type { AttachedFile } from '../types';

// ── Small icon-button (also used by Sidebar) ─────────────────────────────────
export function IBtn({
  icon: Icon, title, active = false, onClick, color, size = 14, style: xtra = {},
}: {
  icon: React.ElementType; title?: string; active?: boolean;
  onClick?: () => void; color?: string; size?: number; style?: React.CSSProperties;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button title={title} onClick={onClick}
      onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        width: 28, height: 28, borderRadius: 6, border: 'none',
        background: hov || active ? 'rgba(128,128,128,0.12)' : 'transparent',
        cursor: 'pointer', transition: 'background 0.12s',
        color: color ?? (active ? '#d97757' : 'inherit'), flexShrink: 0, ...xtra,
      }}
    >
      <Icon size={size} />
    </button>
  );
}

// ── Suggestion card ───────────────────────────────────────────────────────────
export function SuggestionCard({ icon, title, prompt, C: colors, onClick }: {
  icon: string; title: string; prompt: string; C: C; onClick: () => void;
}) {
  const [hov, setHov] = useState(false);
  return (
    <button onClick={onClick} onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
      style={{ textAlign: 'left', padding: '14px 16px', borderRadius: 12, border: `1px solid ${hov ? colors.brand : colors.border}`, background: hov ? colors.brandLight : colors.white, cursor: 'pointer', transition: 'all 0.15s' }}>
      <div style={{ fontSize: 18, marginBottom: 6 }}>{icon}</div>
      <div style={{ fontSize: 13, fontWeight: 600, color: colors.text, marginBottom: 3 }}>{title}</div>
      <div style={{ fontSize: 11.5, color: colors.textMuted, lineHeight: 1.4 }}>{prompt}</div>
    </button>
  );
}

// ── Input area ────────────────────────────────────────────────────────────────
export interface InputAreaProps {
  input: string;
  setInput: (v: string) => void;
  onSend: () => void;
  isTyping: boolean;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  C: C;
  attachedFiles: AttachedFile[];
  onFileAttached: (f: AttachedFile) => void;
  onFileRemoved: (name: string) => void;
}

export function InputArea({
  input, setInput, onSend, isTyping, textareaRef, C: colors,
  attachedFiles, onFileAttached, onFileRemoved,
}: InputAreaProps) {
  const [focused, setFocused] = useState(false);

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = e => {
      const content = e.target?.result as string;
      onFileAttached({ name: file.name, content: content ?? '' });
    };
    reader.readAsText(file);
  };

  const hasContent = input.trim().length > 0 || attachedFiles.length > 0;

  return (
    <div style={{ flexShrink: 0, padding: '8px 20px 18px', background: colors.bg }}>
      <div style={{ maxWidth: 720, margin: '0 auto' }}>
        <div style={{ display: 'flex', flexDirection: 'column', background: colors.inputBg, border: `1.5px solid ${focused ? colors.brand : colors.border}`, borderRadius: 16, overflow: 'hidden', boxShadow: focused ? `0 0 0 3px ${colors.brand}22` : `0 2px 8px ${colors.shadow}`, transition: 'border-color 0.15s, box-shadow 0.15s' }}>

          {attachedFiles.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '10px 14px 0' }}>
              {attachedFiles.map(f => (
                <span key={f.name} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, background: colors.brandLight, color: colors.brand, border: `1px solid ${colors.hitlBdr}`, borderRadius: 8, padding: '3px 8px', maxWidth: 200 }}>
                  <Paperclip size={11} style={{ flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name}</span>
                  <button onClick={() => onFileRemoved(f.name)} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'flex', color: colors.brand, flexShrink: 0 }}><X size={11} /></button>
                </span>
              ))}
            </div>
          )}

          <textarea ref={textareaRef} value={input} onChange={e => setInput(e.target.value)}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onSend(); } }}
            placeholder="Message OpsBrain…" rows={1}
            style={{ resize: 'none', background: 'transparent', border: 'none', outline: 'none', padding: '13px 16px 6px', fontSize: 14, color: colors.text, lineHeight: 1.65, maxHeight: 200, overflowY: 'auto', fontFamily: 'inherit' }}
          />

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 10px 10px' }}>
            <div style={{ display: 'flex', gap: 1 }}>
              {/* File */}
              <label title="Attach file (text / CSV / JSON / Markdown)"
                style={{ padding: 6, borderRadius: 7, cursor: 'pointer', color: colors.textMuted, display: 'flex', alignItems: 'center', transition: 'all 0.12s' }}
                onMouseEnter={e => { (e.currentTarget as HTMLLabelElement).style.color = colors.text; }}
                onMouseLeave={e => { (e.currentTarget as HTMLLabelElement).style.color = colors.textMuted; }}>
                <FileText size={15} />
                <input type="file" accept=".txt,.csv,.json,.md,.py,.js,.ts,.html,.xml,.yaml,.yml,.log" style={{ display: 'none' }}
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; }} />
              </label>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {input.length > 200 && <span style={{ fontSize: 11, color: colors.textMuted }}>{input.length}</span>}
              <button onClick={onSend} disabled={!hasContent || isTyping} title="Send (Enter)"
                style={{ width: 34, height: 34, borderRadius: 10, border: 'none', background: (!hasContent || isTyping) ? `${colors.brand}44` : colors.brand, cursor: (!hasContent || isTyping) ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'background 0.15s, transform 0.1s', boxShadow: (!hasContent || isTyping) ? 'none' : `0 2px 8px ${colors.brand}55` }}
                onMouseEnter={e => { if (!e.currentTarget.disabled) e.currentTarget.style.transform = 'scale(1.05)'; }}
                onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; }}>
                {isTyping ? <Loader2 size={15} color="#fff" className="animate-spin" /> : <Send size={15} color="#fff" />}
              </button>
            </div>
          </div>
        </div>
        <p style={{ textAlign: 'center', fontSize: 11, color: colors.textMuted, margin: '7px 0 0', lineHeight: 1.4 }}>
          OpsBrain may make mistakes. Verify important decisions before acting.
        </p>
      </div>
    </div>
  );
}
