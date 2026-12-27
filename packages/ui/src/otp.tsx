'use client';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { cx } from './basics.tsx';

const SIZE = 6;
/**
 * Six boxes, but one real field under them. So a code can be pasted or filled in by the phone, and a screen reader
 * meets a single field with a name instead of six without one. The arrow keys, Home and End move between the digits,
 * and typing replaces the digit that is marked.
 */
export function CodeInput({
  label,
  name = 'code',
  error,
  hint,
  attempt = 0,
  waits = false,
}: {
  label: string;
  name?: string;
  error?: string | undefined;
  hint?: string;
  /** Changes when a code was refused: all of it is then marked, and typing starts again. */
  attempt?: number;
  /** There is something to do before typing, so the field does not take the focus by itself. */
  waits?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const boxes = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState('');
  const [marked, setMarked] = useState<[number, number] | null>(null);
  const mark = (from: number, to: number) => {
    input.current?.setSelectionRange(from, to);
    setMarked([from, Math.max(to, from + 1)]);
  };

  useEffect(() => {
    if (!waits) input.current?.focus();
  }, [waits]);
  useEffect(() => {
    if (!attempt) return;
    input.current?.focus();
    mark(0, SIZE);
  }, [attempt]);

  /** A caret between two digits marks the one after it. */
  const follow = () => {
    const el = input.current;
    if (!el || document.activeElement !== el) return;
    const [from, to] = [el.selectionStart ?? 0, el.selectionEnd ?? 0];
    if (from < to || !el.value) return setMarked([from, Math.max(to, 1)]);
    const at = Math.min(from, SIZE - 1);
    mark(at, Math.min(at + 1, el.value.length));
  };
  useEffect(follow, [value]);
  const move = (e: KeyboardEvent) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const from = input.current!.selectionStart ?? 0;
    const last = Math.min(value.length, SIZE - 1);
    const to = { ArrowLeft: Math.max(0, from - 1), ArrowRight: Math.min(last, from + 1), Home: 0, End: last }[
      e.key
    ];
    if (to === undefined) return;
    e.preventDefault();
    mark(to, Math.min(to + 1, value.length));
  };
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold text-ink">
        {label}
      </label>
      <div className="relative">
        <div
          ref={boxes}
          aria-hidden
          className="grid grid-cols-[repeat(3,1fr)_2px_repeat(3,1fr)] gap-1.5 min-[360px]:gap-2"
        >
          {Array.from({ length: SIZE }, (_, i) => {
            const on = marked && i >= marked[0] && i < marked[1];
            return (
              <span
                key={i}
                data-digit
                className={cx(
                  'tnum grid h-[var(--digit,48px)] place-items-center rounded-sm border bg-canvas text-[22px] font-semibold text-ink transition-colors duration-150',
                  i === 3 && 'col-start-5',
                  on
                    ? 'border-primary bg-primary-light shadow-[inset_0_0_0_1px_var(--color-primary)]'
                    : error
                      ? 'border-destructive-pressed'
                      : value[i]
                        ? 'border-muted-soft'
                        : 'border-hairline',
                )}
              >
                {value[i] ?? (on && <span className="ak-caret h-6 w-px bg-ink" />)}
              </span>
            );
          })}
        </div>
        <input
          ref={input}
          id={id}
          name={name}
          value={value}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className="absolute inset-0 h-full w-full cursor-text text-base opacity-0"
          onChange={(e) => setValue(e.target.value.replace(/\D/g, '').slice(0, SIZE))}
          onKeyDown={move}
          onSelect={follow}
          onFocus={follow}
          onBlur={() => setMarked(null)}
          onClick={(e) => {
            const all = [...boxes.current!.querySelectorAll('[data-digit]')];
            const hit = all.findIndex((b) => e.clientX <= b.getBoundingClientRect().right + 4);
            const at = Math.min(hit < 0 ? SIZE - 1 : hit, value.length);
            mark(at, Math.min(at + 1, value.length));
          }}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="mt-2.5 text-sm text-[#b91c1c]">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-2.5 text-caption text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
