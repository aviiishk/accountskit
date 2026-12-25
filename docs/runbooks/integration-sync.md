# Integration sync

**No accounting-system integration exists.** The registry in `packages/integrations` is empty on purpose, and customers see "none available". The machinery below is built and tested with a test adapter.

## How a sync works

One job handles one page at a time. After each page the cursor and the counts are saved, so a failed run continues where it stopped. Temporary errors are retried with growing delays. A `PermanentError` stops at once and is shown to the customer. The job checks that its workspace matches the run's workspace.

## Adding an adapter

1. Get the product owner's approval and a sandbox account from the provider.
2. Implement `IntegrationAdapter`. `syncPage` must be safe to repeat, so use the provider's IDs as unique keys.
3. Keep credentials in a secret store. `secret_ref` holds a reference, never the secret itself.
4. Test: repeated page, failure half-way, expired credentials, wrong workspace, amounts and currencies.
5. Register it. Until then the interface does not offer it.

## When a sync fails

| Shown | Do |
|---|---|
| Failed, with an error code | The customer must reconnect or fix permissions. Retrying does not help |
| Dead in Admin, Jobs | Read the error, fix the cause, press Retry. It continues from the saved cursor |
| Syncing for a very long time | Check the worker. A lost worker's job is taken over when its lease ends |
