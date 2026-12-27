'use client';
import { useEffect, useRef } from 'react';
import type { FieldReading, PageText } from '@accountskit/accounting';

const PROBLEMS: Record<string, string> = {
  PASSWORD: 'This PDF has a password. Save a copy without the password and add that one.',
  DAMAGED: 'This file is damaged or is not the type its name says.',
  TOO_MANY_PAGES: 'This PDF has more than 20 pages. Add each invoice as a file of its own.',
  OCR_FAILED: 'The text recognition did not start. Reload the page and try again.',
  LOCKED_SHEET: 'This spreadsheet has a password. Save a copy without the password and choose that one.',
  TOO_MANY_ROWS: 'This spreadsheet has more than 25,000 rows. Export fewer days and try again.',
  TIMEOUT: 'Reading took too long. Try a smaller or clearer file.',
  NOT_STARTED:
    'The part that reads files did not start. Check your connection, load the page again, and choose the file once more.',
  UNREADABLE:
    'The browser could not open this file. It may have been moved, renamed or left open in another program. Choose it again.',
};
/** Something about the document that its owner can act on. */
export class ReadProblem extends Error {
  constructor(code: string) {
    super(
      PROBLEMS[code] ??
        'This file could not be read. Open it on your computer, save it again as a new file, and choose that one.',
    );
    this.name = 'ReadProblem';
  }
}
export interface Sheet {
  name: string;
  rows: string[][];
}
export interface DocumentReader {
  /** Only the frame of `tools/sheet-reader` answers this one, and the others only that of `tools/document-reader`. */
  sheets(bytes: Uint8Array): Promise<Sheet[]>;
  read(bytes: Uint8Array, onProgress: (text: string) => void): Promise<PageText[]>;
  show(bytes: Uint8Array): Promise<void>;
  highlight(field: FieldReading | null): void;
  zoom(factor: number): void;
}

/** The frame loads within seconds or not at all. Without a limit the page would wait for ever. */
export const inTime = <T,>(ready: Promise<T>): Promise<T> =>
  Promise.race([
    ready,
    new Promise<never>((_, reject) => setTimeout(() => reject(new ReadProblem('NOT_STARTED')), 20_000)),
  ]);
/** The bytes of a chosen file. The browser's own error is in its own words, so it is replaced. */
export const bytesOf = (file: File): Promise<Uint8Array> =>
  file.arrayBuffer().then(
    (b) => new Uint8Array(b),
    () => {
      throw new ReadProblem('UNREADABLE');
    },
  );

const finite = (...n: unknown[]) => n.every((v) => typeof v === 'number' && Number.isFinite(v));
/** The frame works on files from strangers, so its answer is checked like any other input. */
function safePages(v: unknown): PageText[] {
  if (!Array.isArray(v)) throw new ReadProblem('FAILED');
  return v.slice(0, 20).map((p: PageText) => {
    if (!finite(p.width, p.height) || !Array.isArray(p.words)) throw new ReadProblem('FAILED');
    return {
      width: p.width,
      height: p.height,
      scanned: p.scanned === true,
      words: p.words
        .slice(0, 20_000)
        .filter((w) => typeof w.t === 'string' && finite(w.x, w.y, w.w, w.h, w.c, ...(w.at ?? [])))
        .map(({ t, x, y, w, h, c, at }) => ({ t: t.slice(0, 200), x, y, w, h, c, ...(at && { at }) })),
    };
  });
}

function safeSheets(v: unknown): Sheet[] {
  if (!Array.isArray(v)) throw new ReadProblem('FAILED');
  return v.slice(0, 40).map((s: Sheet) => {
    if (typeof s?.name !== 'string' || !Array.isArray(s.rows)) throw new ReadProblem('FAILED');
    return {
      name: s.name.slice(0, 100),
      rows: s.rows
        .slice(0, 25_000)
        .map((r) =>
          Array.isArray(r) ? r.slice(0, 80).map((c) => (typeof c === 'string' ? c.slice(0, 500) : '')) : [],
        ),
    };
  });
}

/** Opens the one message channel to a frame of `tools/document-reader` or `tools/sheet-reader`. */
function connect(frame: HTMLIFrameElement, onReady: (r: DocumentReader) => void): () => void {
  const { port1, port2 } = new MessageChannel();
  const waiting = new Map<
    number,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; progress?: (text: string) => void }
  >();
  let last = 0;
  const ask = (message: object, progress?: (text: string) => void) =>
    new Promise<unknown>((resolve, reject) => {
      const id = ++last;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(new ReadProblem('TIMEOUT'));
      }, 240_000);
      const end =
        <T,>(fn: (v: T) => void) =>
        (v: T) => {
          clearTimeout(timer);
          waiting.delete(id);
          fn(v);
        };
      waiting.set(id, { resolve: end(resolve), reject: end(reject), ...(progress && { progress }) });
      port1.postMessage({ id, ...message });
    });
  port1.onmessage = ({ data }) => {
    if (data?.ready)
      return onReady({
        read: async (bytes, onProgress) => safePages(await ask({ type: 'read', bytes }, onProgress)),
        sheets: async (bytes) => safeSheets(await ask({ type: 'sheets', bytes })),
        show: async (bytes) => void (await ask({ type: 'show', bytes })),
        highlight: (field) => void ask({ type: 'highlight', field }).catch(() => {}),
        zoom: (factor) => void ask({ type: 'zoom', factor }).catch(() => {}),
      });
    const w = waiting.get(data?.id);
    if (!w) return;
    if (typeof data.progress === 'string') w.progress?.(data.progress.slice(0, 100));
    else if (data.error) w.reject(new ReadProblem(String(data.error)));
    else w.resolve(data.result);
  };
  frame.contentWindow!.postMessage('accountskit:reader', new URL(frame.src).origin, [port2]);
  return () => {
    port1.close();
    for (const w of waiting.values()) w.reject(new ReadProblem('FAILED'));
  };
}

/**
 * Documents are parsed and drawn in a frame on the tools' own origin, away from this page and its session. The frame has
 * no access to the API: this page gives it the bytes and gets words or a picture back.
 */
export function ReaderFrame({
  src,
  onReady,
  hidden = false,
  className,
}: {
  src: string;
  onReady: (r: DocumentReader) => void;
  /** Only for reading: nothing to see and nothing to focus. */
  hidden?: boolean;
  className?: string;
}) {
  const close = useRef<(() => void) | null>(null);
  useEffect(() => () => close.current?.(), []);
  return (
    <iframe
      src={src}
      title="Document"
      sandbox="allow-scripts allow-same-origin"
      aria-hidden={hidden || undefined}
      tabIndex={hidden ? -1 : 0}
      onLoad={(e) => {
        close.current?.();
        close.current = connect(e.currentTarget, onReady);
      }}
      className={hidden ? 'pointer-events-none fixed bottom-0 left-0 size-px border-0 opacity-0' : className}
    />
  );
}
