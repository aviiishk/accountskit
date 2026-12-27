'use client';
import type { ReactNode } from 'react';
import { reconcileBank } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="bank-reconciliation" engine={reconcileBank}>
      {children}
    </AssistantTool>
  );
}
