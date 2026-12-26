import {
  Boxes,
  Calculator,
  FileSpreadsheet,
  FileText,
  Landmark,
  ListChecks,
  Receipt,
  Scale,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

/** The registry stores a key, never markup. An unknown key falls back to a neutral icon. */
const TOOL_ICONS: Record<string, LucideIcon> = {
  'file-spreadsheet': FileSpreadsheet,
  'file-text': FileText,
  receipt: Receipt,
  scale: Scale,
  calculator: Calculator,
  landmark: Landmark,
  'list-checks': ListChecks,
  wrench: Wrench,
};
export const TOOL_ICON_KEYS = Object.keys(TOOL_ICONS);
export function ToolIcon({ name, size = 24 }: { name: string; size?: number }) {
  const Icon = TOOL_ICONS[name] ?? Boxes;
  return <Icon size={size} strokeWidth={1.75} aria-hidden />;
}
