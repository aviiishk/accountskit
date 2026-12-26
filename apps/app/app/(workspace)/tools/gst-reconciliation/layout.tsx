import type { ReactNode } from 'react';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return <AssistantTool slug="gst-reconciliation">{children}</AssistantTool>;
}
