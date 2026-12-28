'use client';
import { CircleAlert, Eye, EyeOff, Search, X } from 'lucide-react';
import {
  useId,
  useState,
  type FormEventHandler,
  type InputEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cx } from './basics.tsx';
import { useFieldCheck } from './field-check.ts';

const CONTROL =
  'w-full rounded-sm border bg-canvas px-(--field-pad) text-(length:--field-text) text-ink transition-colors duration-150 focus:border-primary disabled:bg-surface-sunken disabled:text-muted';
const edge = (error?: string) =>
  error ? 'border-destructive-pressed' : 'border-hairline hover:border-muted-soft';

interface Labelled {
  label: string;
  hint?: ReactNode;
  error?: string | undefined;
}
function Field({ id, label, hint, error, children }: Labelled & { id: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-caption text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 flex gap-1.5 text-sm text-[#b91c1c]">
          <CircleAlert size={15} className="mt-[3px] shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}
/** The field's own check, joined with what the page itself listens to. */
function useChecked<E extends HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
  error: string | undefined,
  onInput: FormEventHandler<E> | undefined,
) {
  const check = useFieldCheck(error);
  return {
    error: check.error,
    listen: {
      onInvalid: check.onInvalid,
      onInput: (e: InputEvent<E>) => {
        check.onInput(e);
        onInput?.(e);
      },
    },
  };
}
const described = (id: string, hint: ReactNode, error?: string) => ({
  'aria-invalid': error ? true : undefined,
  'aria-describedby': error ? `${id}-error` : hint ? `${id}-hint` : undefined,
});

export function Input({
  label,
  hint,
  error: given,
  className,
  onInput,
  ...rest
}: Labelled & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const { error, listen } = useChecked<HTMLInputElement>(given, onInput);
  return (
    <Field {...{ id, label, hint, error }}>
      <input
        id={id}
        className={cx(CONTROL, edge(error), 'h-(--field)', className)}
        {...described(id, hint, error)}
        {...rest}
        {...listen}
      />
    </Field>
  );
}
export function PasswordInput({
  label,
  hint,
  error: given,
  onInput,
  ...rest
}: Labelled & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const { error, listen } = useChecked<HTMLInputElement>(given, onInput);
  return (
    <Field {...{ id, label, hint, error }}>
      <div className="relative">
        <input
          id={id}
          {...described(id, hint, error)}
          {...rest}
          {...listen}
          type={shown ? 'text' : 'password'}
          className={cx(CONTROL, edge(error), 'h-(--field) pr-14')}
        />
        <button
          type="button"
          onClick={() => setShown(!shown)}
          aria-label={shown ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0.5 right-0.5 grid w-11 place-items-center rounded-sm text-muted hover:text-ink"
        >
          {shown ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}
        </button>
      </div>
    </Field>
  );
}
export function Select({
  label,
  hint,
  error: given,
  children,
  className,
  onInput,
  ...rest
}: Labelled & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  const { error, listen } = useChecked<HTMLSelectElement>(given, onInput);
  return (
    <Field {...{ id, label, hint, error }}>
      <select
        id={id}
        className={cx(CONTROL, edge(error), 'ak-select h-(--field) pr-10', className)}
        {...described(id, hint, error)}
        {...rest}
        {...listen}
      >
        {children}
      </select>
    </Field>
  );
}
export function Textarea({
  label,
  hint,
  error: given,
  onInput,
  ...rest
}: Labelled & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const { error, listen } = useChecked<HTMLTextAreaElement>(given, onInput);
  return (
    <Field {...{ id, label, hint, error }}>
      <textarea
        id={id}
        rows={3}
        className={cx(CONTROL, edge(error), 'py-2.5')}
        {...described(id, hint, error)}
        {...rest}
        {...listen}
      />
    </Field>
  );
}
export function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="grid h-11 w-14 place-items-center rounded-full disabled:opacity-50"
    >
      <span
        className={cx(
          'flex h-6 w-10 items-center rounded-full p-0.5 transition-colors duration-200',
          checked ? 'bg-primary' : 'bg-muted-soft',
        )}
      >
        <span
          className={cx(
            'size-5 rounded-full bg-white transition-transform duration-200 ease-ak',
            checked && 'translate-x-4',
          )}
        />
      </span>
    </button>
  );
}
export function SearchBar({
  label,
  placeholder = label,
  value,
  onChange,
}: {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="relative min-w-0 flex-1 basis-64">
      <Search
        size={18}
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
        aria-hidden
      />
      <input
        type="text"
        role="searchbox"
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        className="h-(--field) w-full text-ellipsis rounded-sm border border-hairline bg-canvas pr-11 pl-10 text-(length:--field-text) text-ink transition-colors duration-150 hover:border-muted-soft focus:border-primary"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
          className="absolute inset-y-0 right-0.5 grid w-10 place-items-center rounded-sm text-muted hover:text-ink"
        >
          <X size={18} aria-hidden />
        </button>
      )}
    </div>
  );
}
/** A compact select for filters and table rows; the label is read out but not shown. */
export function MiniSelect({
  label,
  className,
  children,
  ...rest
}: { label: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      aria-label={label}
      className={cx(
        'ak-select h-(--field) max-w-full rounded-sm border border-hairline bg-canvas pr-9 pl-3 text-(length:--field-text) text-ink transition-colors duration-150 hover:border-muted-soft focus:border-primary',
        className,
      )}
      {...rest}
    >
      {children}
    </select>
  );
}
