import React, { useEffect, useRef, useCallback } from 'react';
import { Menu, Sun, Moon, Sparkles } from 'lucide-react';

import { LIGHT, DARK, ThemeContext, type C } from './theme';
import { LS_DARK, LS_SW, SIDEBAR_MIN, SIDEBAR_MAX, SIDEBAR_DEF } from './constants';
import { LiveTrace } from './components/TracePanel';
import { Sidebar } from './components/Sidebar';
import { InputArea, SuggestionCard, IBtn } from './components/InputArea';
import { ActionCard } from './components/ActionCard';
import { MessageBubble } from './components/MessageBubble';
import { useChat } from './hooks/useChat';

export default function App() {
  const [darkMode, setDarkMode]       = React.useState(() => localStorage.getItem(LS_DARK) === '1');
  const [sidebarOpen, setSidebarOpen] = React.useState(true);
  const [sidebarWidth, setSidebarWidth] = React.useState(() => Number(localStorage.getItem(LS_SW)) || SIDEBAR_DEF);

  const C = (darkMode ? DARK : LIGHT) as C;

  const isResizing = useRef(false);

  const {
    messages, input, setInput, threadId,
    pendingActions, isTyping, feedback, setFeedback,
    sessions, steps, attachedFiles, setAttachedFiles,
    thumbs, setThumbs, copiedId, setCopiedId,
    textareaRef, messagesEndRef,
    handleSend, handleAction, retryMsg, editUserMsg,
    startNewChat, deleteSession, restoreSession,
    lastAiMsgIdx,
  } = useChat();

  useEffect(() => {
    localStorage.setItem(LS_DARK, darkMode ? '1' : '0');
    document.body.setAttribute('data-theme', darkMode ? 'dark' : 'light');
    document.body.style.backgroundColor = C.bg;
  }, [darkMode, C.bg]);

  useEffect(() => { localStorage.setItem(LS_SW, String(sidebarWidth)); }, [sidebarWidth]);

  // Sidebar drag-to-resize
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      if (!isResizing.current) return;
      setSidebarWidth(Math.min(Math.max(e.clientX, SIDEBAR_MIN), SIDEBAR_MAX));
    };
    const onUp = () => {
      isResizing.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
  }, []);

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  const copyMsg = useCallback((id: string, content: string) => {
    navigator.clipboard.writeText(content).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  }, [setCopiedId]);

  const thumbMsg = useCallback((id: string, val: 'up' | 'down') => {
    setThumbs(p => ({ ...p, [id]: p[id] === val ? null : val }));
  }, [setThumbs]);

  return (
    <ThemeContext.Provider value={C}>
      <div style={{ display: 'flex', height: '100vh', overflow: 'hidden', background: C.bg, color: C.text, fontFamily: "'Geist Variable', -apple-system, sans-serif" }}>

        {/* ══ SIDEBAR ══ */}
        {sidebarOpen && (
          <Sidebar
            C={C} darkMode={darkMode} sidebarWidth={sidebarWidth}
            threadId={threadId} sessions={sessions}
            onNewChat={startNewChat}
            onRestoreSession={restoreSession}
            onDeleteSession={deleteSession}
            onClose={() => setSidebarOpen(false)}
            onToggleDark={() => setDarkMode(d => !d)}
            onResize={handleResizeStart}
          />
        )}

        {/* ══ MAIN ══ */}
        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, height: '100vh', background: C.bg }}>

          {!sidebarOpen && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '10px 14px', flexShrink: 0, borderBottom: `1px solid ${C.border}` }}>
              <IBtn icon={Menu} title="Open sidebar" onClick={() => setSidebarOpen(true)} color={C.textMuted} />
              <IBtn icon={darkMode ? Sun : Moon} title={darkMode ? 'Light mode' : 'Dark mode'} onClick={() => setDarkMode(d => !d)} color={C.textMuted} />
            </div>
          )}

          {/* ── Message list ── */}
          <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
            <div style={{ maxWidth: 740, margin: '0 auto', padding: '16px 20px 8px', display: 'flex', flexDirection: 'column', gap: 4 }}>

              {/* Empty state */}
              {messages.length === 0 && !isTyping && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', paddingTop: 64 }}>
                  <div style={{ width: 52, height: 52, borderRadius: 18, background: C.brand, display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: 22, boxShadow: `0 4px 20px ${C.brand}44` }}>
                    <Sparkles size={24} color="#fff" />
                  </div>
                  <h2 style={{ fontSize: 28, fontWeight: 600, letterSpacing: '-0.03em', margin: '0 0 10px', color: C.text }}>How can I help?</h2>
                  <p style={{ fontSize: 14, color: C.textMuted, margin: '0 0 32px', maxWidth: 380, lineHeight: 1.6 }}>
                    Ask about sales, inventory, customers, campaigns, or past incidents.
                  </p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10, width: '100%', maxWidth: 520 }}>
                    {[
                      { icon: '🔍', title: 'Root cause analysis', q: "Why did sales drop yesterday? Show me all contributing factors across inventory, marketing, and support." },
                      { icon: '📦', title: 'Inventory check',     q: 'Which products are running low on stock and should we restock immediately?' },
                      { icon: '🎯', title: 'Campaign review',     q: "We have the Summer Audio Sale running but sales are down — what's going on?" },
                      { icon: '🛡️', title: 'Ticket moderation',   q: 'Check ticket T004 and decide what action to take.' },
                    ].map(s => (
                      <SuggestionCard key={s.title} icon={s.icon} title={s.title} prompt={s.q} C={C}
                        onClick={() => { setInput(s.q); setTimeout(() => textareaRef.current?.focus(), 50); }} />
                    ))}
                  </div>
                </div>
              )}

              {/* Messages */}
              {messages.map((msg, i) => (
                <MessageBubble
                  key={msg.id} msg={msg}
                  isLast={i === lastAiMsgIdx} isTyping={isTyping}
                  thumbState={thumbs[msg.id] ?? null} copiedId={copiedId} C={C}
                  onThumb={thumbMsg} onCopy={copyMsg}
                  onRetry={retryMsg} onEdit={editUserMsg}
                />
              ))}

              {/* Live trace (during streaming) */}
              {isTyping && (
                <div style={{ display: 'flex', gap: 12, paddingTop: 8 }}>
                  <div style={{ width: 30, height: 30, borderRadius: 10, background: C.sidebarBg, border: `1px solid ${C.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: 1 }}>
                    <Sparkles size={13} color={C.brand} />
                  </div>
                  <div style={{ flex: 1, paddingTop: 2 }}>
                    <LiveTrace steps={steps} C={C} />
                  </div>
                </div>
              )}

              {/* HITL action cards */}
              {pendingActions.map(action => (
                <ActionCard
                  key={action.action_index}
                  action={action}
                  feedback={feedback[action.action_index] ?? ''}
                  C={C}
                  onFeedbackChange={val => setFeedback(p => ({ ...p, [action.action_index]: val }))}
                  onApprove={() => handleAction(action.action_index, true)}
                  onReject={() => handleAction(action.action_index, false)}
                />
              ))}

              <div ref={messagesEndRef} style={{ height: 8 }} />
            </div>
          </div>

          {/* Input area */}
          <InputArea
            input={input} setInput={setInput} onSend={handleSend} isTyping={isTyping}
            textareaRef={textareaRef} C={C} attachedFiles={attachedFiles}
            onFileAttached={f => setAttachedFiles(prev => [...prev, f])}
            onFileRemoved={name => setAttachedFiles(prev => prev.filter(f => f.name !== name))}
          />
        </div>
      </div>
    </ThemeContext.Provider>
  );
}
