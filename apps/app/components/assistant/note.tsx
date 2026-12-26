'use client';
import { useState, type ReactNode } from 'react';
import { Alert, Button, Select, Textarea } from '@accountskit/ui';

/** What to do next about one row, and a note about it. */
export function NoteForm<A extends string>({
  actions,
  old,
  locked,
  saving,
  failed,
  save,
  children,
}: {
  actions: Record<A, string>;
  old: { action: A | null; text: string } | undefined;
  locked: boolean;
  saving: boolean;
  failed: boolean;
  /** Null takes the note away. */
  save: (note: { action: A | null; text: string } | null) => void;
  /** Another button, on the left. */
  children?: ReactNode;
}) {
  const [action, setAction] = useState<A | ''>(old?.action ?? '');
  const [text, setText] = useState(old?.text ?? '');
  return (
    <>
      <Select
        label="Next step"
        value={action}
        disabled={locked}
        onChange={(e) => setAction(e.target.value as A | '')}
        className="h-11!"
      >
        <option value="">None</option>
        {Object.entries<string>(actions).map(([k, name]) => (
          <option key={k} value={k}>
            {name}
          </option>
        ))}
      </Select>
      <Textarea
        label="Note"
        rows={2}
        maxLength={500}
        value={text}
        disabled={locked}
        onChange={(e) => setText(e.target.value)}
      />
      {failed && <Alert tone="danger">This was not saved. Close this window to see why.</Alert>}
      <div className="flex flex-wrap justify-end gap-2">
        {children}
        {!locked && (
          <Button
            size="sm"
            busy={saving}
            disabled={saving || (action === (old?.action ?? '') && text === (old?.text ?? ''))}
            onClick={() => save(action || text.trim() ? { action: action || null, text: text.trim() } : null)}
          >
            Save
          </Button>
        )}
      </div>
    </>
  );
}
