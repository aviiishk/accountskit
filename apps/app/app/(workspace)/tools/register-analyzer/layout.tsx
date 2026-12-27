'use client';
import type { ReactNode } from 'react';
import { checkRegister } from '@accountskit/accounting';
import { AssistantTool } from '@/components/assistant/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <AssistantTool slug="register-analyzer" engine={checkRegister}>
      {children}
    </AssistantTool>
  );
}
