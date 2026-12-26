import type { ReactNode } from 'react';
import { InvoiceTool } from '@/components/invoice/tool';

export default function Layout({ children }: { children: ReactNode }) {
  return <InvoiceTool>{children}</InvoiceTool>;
}
