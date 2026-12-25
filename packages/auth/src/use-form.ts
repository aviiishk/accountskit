'use client';
import { useState, type FormEvent } from 'react';
import { RequestError } from './client.ts';

/** Runs a form's request once at a time and keeps its errors. Field names match the API's validation paths. */
export function useForm(submit: (data: FormData) => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<RequestError | null>(null);
  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await submit(new FormData(e.currentTarget));
    } catch (err) {
      setError(
        err instanceof RequestError
          ? err
          : new RequestError(0, 'UNKNOWN', 'Something went wrong. Try again.'),
      );
    } finally {
      setBusy(false);
    }
  };
  const fields = error?.fields ?? {};
  return {
    onSubmit,
    busy,
    fields,
    message: error && !Object.keys(fields).length ? error.message : null,
    code: error?.code,
  };
}
