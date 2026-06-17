import { useState, useRef, useEffect, useCallback } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { Message, PendingAction, StepEvent, ChatSession, AttachedFile } from '../types';
import { loadSessions, saveSessions } from '../utils';

export interface UseChatReturn {
  messages: Message[];
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
  threadId: string;
  pendingActions: PendingAction[];
  isTyping: boolean;
  feedback: Record<number, string>;
  setFeedback: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  sessions: ChatSession[];
  steps: StepEvent[];
  attachedFiles: AttachedFile[];
  setAttachedFiles: React.Dispatch<React.SetStateAction<AttachedFile[]>>;
  thumbs: Record<string, 'up' | 'down' | null>;
  setThumbs: React.Dispatch<React.SetStateAction<Record<string, 'up' | 'down' | null>>>;
  copiedId: string | null;
  setCopiedId: (id: string | null) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  messagesEndRef: React.RefObject<HTMLDivElement | null>;
  sendMessage: (apiText: string, display?: string, attachments?: { name: string }[]) => void;
  handleSend: () => void;
  handleAction: (actionIndex: number, approved: boolean) => Promise<void>;
  retryMsg: (assistantMsgId: string) => void;
  editUserMsg: (msg: Message) => void;
  startNewChat: () => void;
  deleteSession: (id: string) => void;
  restoreSession: (s: ChatSession) => void;
  lastAiMsgIdx: number;
}

export function useChat(): UseChatReturn {
  const [messages,       setMessages]       = useState<Message[]>([]);
  const [input,          setInput]          = useState('');
  const [threadId,       setThreadId]       = useState<string>(uuidv4);
  const [pendingActions, setPendingActions] = useState<PendingAction[]>([]);
  const [isTyping,       setIsTyping]       = useState(false);
  const [feedback,       setFeedback]       = useState<Record<number, string>>({});
  const [sessions,       setSessions]       = useState<ChatSession[]>(loadSessions);
  const [steps,          setSteps]          = useState<StepEvent[]>([]);
  const [attachedFiles,  setAttachedFiles]  = useState<AttachedFile[]>([]);
  const [thumbs,         setThumbs]         = useState<Record<string, 'up' | 'down' | null>>({});
  const [copiedId,       setCopiedId]       = useState<string | null>(null);

  const textareaRef      = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef   = useRef<HTMLDivElement | null>(null);
  const messagesRef      = useRef(messages);
  const abortCtrlRef     = useRef<AbortController | null>(null);
  const queuedActionsRef = useRef<string[]>([]);

  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, pendingActions, isTyping, steps]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 200)}px`;
  }, [input]);

  // Persist current session
  useEffect(() => {
    if (messages.length === 0) return;
    const label = messages.find(m => m.role === 'user')?.content.slice(0, 52) ?? 'Conversation';
    setSessions(prev => {
      const idx = prev.findIndex(s => s.id === threadId);
      const updated: ChatSession = {
        id: threadId, label,
        createdAt: idx >= 0 ? prev[idx].createdAt : Date.now(),
        messages, pendingActions, steps,
      };
      if (idx >= 0) { const n = [...prev]; n[idx] = updated; return n; }
      return [updated, ...prev];
    });
  }, [messages, pendingActions, steps, threadId]);

  useEffect(() => { saveSessions(sessions); }, [sessions]);

  // ── Core stream ────────────────────────────────────────────────────────────
  const streamChat = useCallback(async (text: string, overrideThreadId?: string) => {
    abortCtrlRef.current?.abort();
    const ctrl = new AbortController();
    abortCtrlRef.current = ctrl;

    setSteps([]);
    setIsTyping(true);
    const localSteps: StepEvent[] = [];
    const tid = overrideThreadId ?? threadId;

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, thread_id: tid }),
        signal: ctrl.signal,
      });
      if (!res.body) throw new Error('No response body');
      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let buf   = '';
      let aiTxt = '';
      const tempId = uuidv4();
      outer: while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const evts = buf.split('\n\n');
        buf = evts.pop() ?? '';
        for (const evt of evts) {
          if (!evt.startsWith('data: ')) continue;
          const raw = evt.slice(6).trim();
          if (raw === '[DONE]') {
            if (localSteps.length > 0) {
              setMessages(prev => prev.map(m => m.id === tempId ? { ...m, steps: [...localSteps] } : m));
            }
            setIsTyping(false);
            break outer;
          }
          try {
            const d = JSON.parse(raw);
            if (d.type === 'message') {
              aiTxt += (aiTxt ? '\n\n' : '') + d.content;
              setMessages(prev => {
                const rest = prev.filter(m => m.id !== tempId);
                return [...rest, { id: tempId, role: 'assistant', content: aiTxt, sender: d.sender }];
              });
            } else if (d.type === 'action_required') {
              setPendingActions(prev =>
                prev.some(a => a.action_index === d.action_index) ? prev : [...prev, d]
              );
            } else if (d.type === 'step') {
              const newStep: StepEvent = { id: uuidv4(), agent: d.agent, tools: d.tools ?? [], next: d.next ?? null };
              localSteps.push(newStep);
              setSteps(prev => [...prev, newStep]);
            } else if (d.type === 'error') {
              const errTxt = `> **Something went wrong:** ${d.content}\n\nIf the issue persists, try rephrasing your request.`;
              setMessages(prev => {
                const rest = prev.filter(m => m.id !== tempId);
                return [...rest, { id: tempId, role: 'assistant', content: errTxt, sender: 'System' }];
              });
            }
          } catch { /* malformed */ }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      console.error('[chat]', err);
      const msg = err instanceof Error ? err.message : String(err);
      setMessages(prev => [...prev, {
        id: uuidv4(), role: 'assistant',
        content: `> **Connection error:** ${msg}\n\nPlease check your connection and try again.`,
        sender: 'System',
      }]);
    } finally {
      if (!ctrl.signal.aborted) setIsTyping(false);
    }
  }, [threadId]);

  // Drain queued approval messages once stream ends
  const sendMessage = useCallback((apiText: string, display?: string, attachments?: { name: string }[]) => {
    if (!apiText.trim() || isTyping) return;
    setMessages(prev => [...prev, { id: uuidv4(), role: 'user', content: apiText, display: display ?? apiText, attachments }]);
    streamChat(apiText);
  }, [streamChat, isTyping]);

  useEffect(() => {
    if (isTyping) return;
    const next = queuedActionsRef.current.shift();
    if (next) sendMessage(next);
  }, [isTyping, sendMessage]);

  const handleSend = () => {
    const t = input.trim();
    if (!t && attachedFiles.length === 0) return;
    const parts: string[] = [];
    if (t) parts.push(t);
    attachedFiles.forEach(f => parts.push(`[File: ${f.name}]\n${f.content}`));
    const apiText = parts.join('\n\n---\n\n');
    const display = t || `[${attachedFiles.map(f => f.name).join(', ')}]`;
    const attMeta = attachedFiles.length > 0 ? attachedFiles.map(f => ({ name: f.name })) : undefined;
    setInput('');
    setAttachedFiles([]);
    sendMessage(apiText, display, attMeta);
  };

  const retryMsg = useCallback((assistantMsgId: string) => {
    const prev = messagesRef.current;
    const idx = prev.findIndex(m => m.id === assistantMsgId);
    if (idx === -1) return;
    let uIdx = -1;
    for (let i = idx - 1; i >= 0; i--) { if (prev[i].role === 'user') { uIdx = i; break; } }
    if (uIdx === -1) return;
    const userContent = prev[uIdx].content;
    setMessages(prev.slice(0, idx));
    setPendingActions([]); setSteps([]); setFeedback({});
    queuedActionsRef.current = [];
    const newTid = uuidv4();
    setThreadId(newTid);
    setTimeout(() => streamChat(userContent, newTid), 0);
  }, [streamChat]);

  const editUserMsg = useCallback((msg: Message) => {
    setMessages(prev => { const idx = prev.findIndex(m => m.id === msg.id); return idx === -1 ? prev : prev.slice(0, idx); });
    setPendingActions([]); setSteps([]);
    queuedActionsRef.current = [];
    setInput(msg.content);
    setTimeout(() => {
      textareaRef.current?.focus();
      const ta = textareaRef.current;
      if (ta) { ta.selectionStart = ta.selectionEnd = ta.value.length; }
    }, 50);
  }, []);

  const handleAction = async (actionIndex: number, approved: boolean) => {
    const fb = feedback[actionIndex] ?? '';
    setPendingActions(prev => prev.filter(a => a.action_index !== actionIndex));
    setFeedback(prev => { const n = { ...prev }; delete n[actionIndex]; return n; });
    const resume = approved
      ? `Action approved${fb ? ` — ${fb}` : ''}. Please continue.`
      : `Action rejected${fb ? ` — ${fb}` : ''}. Please adjust and continue.`;
    try {
      await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action_index: actionIndex, thread_id: threadId, approved, feedback: fb }),
      });
      if (isTyping) {
        queuedActionsRef.current.push(resume);
      } else {
        sendMessage(resume);
      }
    } catch (err) { console.error('[action]', err); }
  };

  const startNewChat = () => {
    abortCtrlRef.current?.abort();
    queuedActionsRef.current = [];
    setMessages([]); setPendingActions([]); setInput('');
    setFeedback({}); setIsTyping(false); setSteps([]);
    setAttachedFiles([]);
    setThreadId(uuidv4());
  };

  const deleteSession = (id: string) => {
    setSessions(prev => prev.filter(s => s.id !== id));
    if (id === threadId) startNewChat();
  };

  const restoreSession = (s: ChatSession) => {
    abortCtrlRef.current?.abort();
    queuedActionsRef.current = [];
    setThreadId(s.id); setMessages(s.messages);
    setPendingActions(s.pendingActions); setSteps(s.steps ?? []);
    setInput(''); setFeedback({}); setIsTyping(false);
  };

  const lastAiMsgIdx = messages.reduce<number>((acc, m, i) => m.role === 'assistant' ? i : acc, -1);

  return {
    messages, input, setInput, threadId, pendingActions,
    isTyping, feedback, setFeedback, sessions, steps,
    attachedFiles, setAttachedFiles,
    thumbs, setThumbs, copiedId, setCopiedId,
    textareaRef, messagesEndRef,
    sendMessage, handleSend, handleAction, retryMsg, editUserMsg,
    startNewChat, deleteSession, restoreSession,
    lastAiMsgIdx,
  };
}
