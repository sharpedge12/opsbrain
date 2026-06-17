// Local type shim for lucide-react (the installed v1.18.0 ships no .d.ts file)
declare module 'lucide-react' {
  import type { ComponentType, SVGProps, CSSProperties } from 'react';

  export interface LucideProps extends SVGProps<SVGSVGElement> {
    size?: string | number;
    color?: string;
    strokeWidth?: string | number;
    absoluteStrokeWidth?: boolean;
    className?: string;
    style?: CSSProperties;
  }

  export type LucideIcon = ComponentType<LucideProps>;

  export const Activity: LucideIcon;
  export const ArrowRight: LucideIcon;
  export const BarChart3: LucideIcon;
  export const Brain: LucideIcon;
  export const ChartPie: LucideIcon;
  export const Check: LucideIcon;
  export const CheckCircle2: LucideIcon;
  export const ChevronDown: LucideIcon;
  export const ChevronRight: LucideIcon;
  export const CircleCheck: LucideIcon;
  export const Copy: LucideIcon;
  export const Database: LucideIcon;
  export const Download: LucideIcon;
  export const FileText: LucideIcon;
  export const GitBranch: LucideIcon;
  export const Loader2: LucideIcon;
  export const Megaphone: LucideIcon;
  export const Menu: LucideIcon;
  export const MessageSquare: LucideIcon;
  export const Mic: LucideIcon;
  export const Moon: LucideIcon;
  export const Package: LucideIcon;
  export const Paperclip: LucideIcon;
  export const Pencil: LucideIcon;
  export const Plus: LucideIcon;
  export const RotateCcw: LucideIcon;
  export const Send: LucideIcon;
  export const ShieldAlert: LucideIcon;
  export const Sparkles: LucideIcon;
  export const Sun: LucideIcon;
  export const Table2: LucideIcon;
  export const ThumbsDown: LucideIcon;
  export const ThumbsUp: LucideIcon;
  export const Trash2: LucideIcon;
  export const TrendingUp: LucideIcon;
  export const X: LucideIcon;
  export const Zap: LucideIcon;
}
