'use client';
import type { ReactNode } from 'react';
import { planLedgers } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="ledger-cleanup" engine={planLedgers}>
      {children}
    </AssistantTool>
  );
}
