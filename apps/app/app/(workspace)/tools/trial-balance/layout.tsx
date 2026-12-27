'use client';
import type { ReactNode } from 'react';
import { reviewTrial } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="trial-balance" engine={reviewTrial}>
      {children}
    </AssistantTool>
  );
}
