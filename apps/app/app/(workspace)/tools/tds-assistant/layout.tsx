'use client';
import type { ReactNode } from 'react';
import { checkTds } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="tds-assistant" engine={checkTds}>
      {children}
    </AssistantTool>
  );
}
