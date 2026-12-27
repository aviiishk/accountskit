'use client';
import type { ReactNode } from 'react';
import { reconcileParty } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="party-reconciliation" engine={reconcileParty}>
      {children}
    </AssistantTool>
  );
}
