// Shared TypeScript types used across the application

export interface AttachedFile {
  name: string;
  content: string;
}

export interface StepEvent {
  id: string;
  agent: string;
  tools: string[];
  next?: string | null;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  display?: string;
  attachments?: { name: string }[];
  sender?: string;
  steps?: StepEvent[];
}

export interface PendingAction {
  action_index: number;
  action: string;
  reason: string;
  agent: string;
}

export interface ChatSession {
  id: string;
  label: string;
  createdAt: number;
  messages: Message[];
  pendingActions: PendingAction[];
  steps: StepEvent[];
}
