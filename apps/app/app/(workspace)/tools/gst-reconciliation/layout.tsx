'use client';
import type { ReactNode } from 'react';
import { reconcileGst } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="gst-reconciliation" engine={reconcileGst}>
      {children}
    </AssistantTool>
  );
}
