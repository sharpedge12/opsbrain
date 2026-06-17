import { CheckCircle2 } from 'lucide-react';
import { Button } from './ui/button';
import { Card, CardContent, CardHeader } from './ui/card';
import type { C } from '../theme';
import type { PendingAction } from '../types';

export interface ActionCardProps {
  action: PendingAction;
  feedback: string;
  C: C;
  onFeedbackChange: (value: string) => void;
  onApprove: () => void;
  onReject: () => void;
}

export function ActionCard({ action, feedback, C: colors, onFeedbackChange, onApprove, onReject }: ActionCardProps) {
  return (
    <div style={{ marginLeft: 42, marginTop: 4 }}>
      {/*
        We use the shadcn Card shell for structure and override individual colors via
        inline styles so the card respects the app's dark/light design tokens rather
        than shadcn's CSS-variable-based theming (which is not wired up here).
      */}
      <Card style={{
        background: colors.white,
        border: `1px solid ${colors.hitlBdr}`,
        borderRadius: 12,
        boxShadow: `0 2px 12px ${colors.shadow}`,
        gap: 0,
      }}>
        <CardHeader style={{ padding: '16px 18px 0' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <div style={{ width: 26, height: 26, borderRadius: 8, background: colors.hitlBg, border: `1px solid ${colors.hitlBdr}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CheckCircle2 size={14} color={colors.brand} />
            </div>
            <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: colors.brand }}>
              Action Required · {action.agent}
            </span>
          </div>
          <p style={{ fontSize: 15, fontWeight: 600, color: colors.text, margin: 0 }}>{action.action}</p>
        </CardHeader>

        <CardContent style={{ padding: '8px 18px 16px' }}>
          <p style={{ fontSize: 13, color: colors.textSub, lineHeight: 1.55, margin: '0 0 14px' }}>{action.reason}</p>

          <textarea
            placeholder="Optional feedback…"
            value={feedback}
            onChange={e => onFeedbackChange(e.target.value)}
            rows={2}
            style={{ width: '100%', resize: 'none', borderRadius: 8, border: `1px solid ${colors.border}`, background: colors.bg, padding: '8px 12px', fontSize: 13, color: colors.text, outline: 'none', marginBottom: 12, boxSizing: 'border-box', fontFamily: 'inherit', lineHeight: 1.5 }}
            onFocus={e => (e.currentTarget.style.borderColor = colors.brand)}
            onBlur={e  => (e.currentTarget.style.borderColor = colors.border)}
          />

          <div style={{ display: 'flex', gap: 8 }}>
            <Button
              onClick={onApprove}
              style={{ flex: 1, height: 36, borderRadius: 9, background: colors.brand, color: '#fff', fontSize: 13, fontWeight: 600, cursor: 'pointer', border: 'none' }}
              className=""
            >
              Approve
            </Button>
            <Button
              variant="outline"
              onClick={onReject}
              style={{ flex: 1, height: 36, borderRadius: 9, border: `1px solid ${colors.border}`, background: colors.bg, color: colors.text, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
              className=""
            >
              Reject
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
