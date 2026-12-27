'use client';
import { useState, type SyntheticEvent } from 'react';

type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
/** What the browser found wrong, in words that say how to put it right. `title` explains a pattern. */
export function wrongIn(el: Control): string {
  const v = el.validity;
  const at = (name: string) => el.getAttribute(name) ?? '';
  if (v.valueMissing)
    return el instanceof HTMLSelectElement
      ? 'Choose one.'
      : at('type') === 'checkbox'
        ? 'Tick this to continue.'
        : at('type') === 'file'
          ? 'Choose a file.'
          : 'Fill this in.';
  if (v.typeMismatch && at('type') === 'email') return 'Enter a full email address, such as name@firm.in.';
  if (v.typeMismatch) return 'This is not written in the right way.';
  if (v.badInput) return at('type') === 'number' ? 'Enter a number.' : 'Enter a full date.';
  if (v.tooShort) return `Use at least ${at('minlength')} characters.`;
  if (v.tooLong) return `Use at most ${at('maxlength')} characters.`;
  if (v.rangeUnderflow) return `Enter ${at('min')} or more.`;
  if (v.rangeOverflow) return `Enter ${at('max')} or less.`;
  if (v.stepMismatch)
    return at('step') === '0.01' ? 'Use at most two decimals.' : 'This number is not allowed.';
  if (v.patternMismatch) return at('title') || 'This is not written in the right way.';
  return el.validationMessage;
}

/**
 * The message under a field. The browser's own check decides, but instead of a bubble that disappears, the reason stays
 * under the field until it is corrected. The server's message is shown the same way and leaves on the first change.
 * The server checks everything again; this only saves the round trip.
 */
export function useFieldCheck(error?: string) {
  const [own, setOwn] = useState('');
  const [seen, setSeen] = useState(false); // the server's message was answered with a change
  if (!error && seen) setSeen(false);
  return {
    error: own || (seen ? undefined : error) || undefined,
    onInvalid: (e: SyntheticEvent<Control>) => {
      e.preventDefault(); // no bubble
      const el = e.currentTarget;
      setOwn(wrongIn(el));
      if (el.form?.querySelector(':is(input, select, textarea):invalid') === el) el.focus();
    },
    onInput: (e: SyntheticEvent<Control>) => {
      if (error) setSeen(true);
      if (own) setOwn(e.currentTarget.validity.valid ? '' : wrongIn(e.currentTarget));
    },
  };
}
