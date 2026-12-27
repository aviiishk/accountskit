'use client';
import type { ReactNode } from 'react';
import { findDuplicates } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="duplicate-invoices" engine={findDuplicates}>
      {children}
    </AssistantTool>
  );
}
