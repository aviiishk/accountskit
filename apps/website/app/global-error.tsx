'use client';
import { BrokenPage } from '@accountskit/ui/problem';
import './globals.css';

/** The last resort: the outermost frame of the app failed, so this page brings its own. */
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body>
        <title>This page could not be shown</title>
        <main className="grid min-h-dvh content-center bg-surface">
          <BrokenPage {...props} bare home={{ href: '/', label: 'Go to the home page' }} />
        </main>
      </body>
    </html>
  );
}
