'use client';
import { Upload } from 'lucide-react';
import { useEffect, useEffectEvent, useState } from 'react';

/** The whole window takes files. While `enabled` is false, for example with a question open, a drop does nothing. */
export function DropFiles({
  enabled,
  title,
  note,
  onFiles,
}: {
  enabled: boolean;
  title: string;
  note: string;
  onFiles: (files: File[]) => void;
}) {
  const [over, setOver] = useState(false);
  const onDrag = useEffectEvent((e: DragEvent) => {
    if (e.type === 'dragleave') {
      if (!e.relatedTarget) setOver(false); // out of the window, not over to another part of the page
      return;
    }
    if (!e.dataTransfer?.types.includes('Files') || !enabled) return;
    e.preventDefault();
    if (e.type === 'dragover') {
      e.dataTransfer.dropEffect = 'copy';
      setOver(true);
      return;
    }
    setOver(false);
    onFiles([...e.dataTransfer.files]);
  });
  useEffect(() => {
    const stop = new AbortController();
    for (const type of ['dragover', 'dragleave', 'drop'] as const)
      window.addEventListener(type, (e) => onDrag(e), { signal: stop.signal });
    return () => stop.abort();
  }, []);
  return (
    over && (
      <div className="ak-fade pointer-events-none fixed inset-x-3 top-19 bottom-3 z-20 grid place-items-center rounded-lg border-2 border-dashed border-primary bg-primary-light/95 px-6 text-center lg:left-67">
        <div className="flex flex-col items-center gap-2">
          <span className="grid size-14 place-items-center rounded-full bg-canvas text-primary shadow-card">
            <Upload size={24} strokeWidth={1.75} aria-hidden />
          </span>
          <p className="mt-1 text-md font-semibold text-primary-pressed">{title}</p>
          <p className="text-sm text-body">{note}</p>
        </div>
      </div>
    )
  );
}
