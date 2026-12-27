# Sign-in and account access: redesign

Every page that a person sees before they are inside AccountsKit now uses one design, in the customer app and in Admin. No sign-in rule, address, session or security control was changed.

Pictures, before and after: `docs/design/auth/`.

## 1. What was there: all pages and states

| Page | States |
| --- | --- |
| Customer `/sign-in` | Form, wrong password, too many attempts, email not confirmed, sending, password just changed, session ended (new), code needed again (new) |
| Customer code step | Empty, incomplete, wrong code, too many attempts |
| Customer `/sign-up` | Form, field errors, sign-up closed, check your email |
| Customer `/forgot-password` | Form, check your email |
| Customer `/auth/confirm` | Confirm email, reset password, change address, first of two mailboxes done, expired or used link, incomplete link, service not reachable |
| Customer `/auth/reset-password` | Form, code step, link no longer active |
| Customer `/invite` | Invitation, sign in first, expired or for another address, incomplete link, loading |
| Customer, any page | Account suspended, app did not load |
| Customer Settings | Two-step setup and turning it off, change of password |
| Admin `/sign-in` | Form, wrong password, session ended (new), new code needed (new), code step, no admin access (two reasons) |
| Admin, any page | Account suspended, Admin did not load |

**Recovery codes do not exist** in the server, so there is no option for them on the screen. Someone who loses their phone is still helped by an operator, as before. The screen says so.

The way through the pages did not change:

- Sign in → code, if two-step is on → the page that was asked for
- Sign up → email → confirm → invitation, if there is one, or first setup
- Forgot password → email → continue → new password → code, if two-step is on → sign in again everywhere
- Invitation → sign in or create an account → accept

## 2. The design

The idea comes from the product: a ruled account sheet.

- **Sign-in, its code step and sign-up** stand beside a panel on screens from 1024 px. The panel shows what the step is about: a bank statement that adds up (the example really does), the phone where the code is, or, in Admin, the audit log.
- **Links from an email, and every refusal**, are one card on the ruled sheet, with one clear next step.
- **On a phone** the card is the whole page, with the sheet as a strip behind the name and larger fields and buttons.
- **Admin** is the same place in ink and grey instead of blue.

The code field shows six boxes. It is ready to type in, takes a pasted code with or without a space, can be filled in by the phone, and works with the arrow keys, Home, End and Backspace. After a wrong code all of it is marked, so typing starts again.

## 3. Shared parts

In `packages/ui/src`, used by both apps. `AuthLayout` and `AuthHeader` are in the main package, because any page may have to say that an account is refused. The rest is in `@accountskit/ui/auth`, so that only the sign-in pages and Settings load it.

| Part | Does |
| --- | --- |
| `AuthLayout` | The frame: with a panel, as a card, or as a phone page. Includes the card and its footer |
| `AuthPanel`, `AuthenticatorPanel` | The panel, and the one with the phone |
| `AuthHeader` | Icon, heading and text. Names the browser tab, and takes the focus when it replaces a form |
| `AuthLink` | Links in a sentence, with room for a finger |
| `CodeInput`, `CodeForm`, `CodeStep` | The six-digit field, its form, and the full step |
| `NewPasswordInput` | A password that is being chosen; says when it is long enough |

Fields, password fields, buttons and messages are the ones the apps already had, one size larger on these pages. A second set would only drift apart. A divider was not built, because there is nothing to divide: no other way to sign in exists.

## 4. Small changes in behaviour

The requests to the server are the same. On the screen:

- When the server refuses an old session, the sign-in page now says that it ended. It opens the same page again afterwards, as before.
- An incomplete code is not sent any more. The page asks for all six digits at once.
- The button stays busy until the next page opens. Before, it became active again for a moment.
- If confirming fails because the service is not reachable, the button stays, so it can be tried again. Before, it disappeared.
- A reset page that is opened without a working link says so and offers a new one. Before, it said "Sign in to continue", or that the "current password" was wrong, on a page that has no such field.
- The first-time setup screens load only for a new account. This made room, so every page of the app stays within its size limit.

## 5. Files changed

- **Shared:** `packages/ui/src/auth.tsx`, `auth-parts.tsx`, `auth-entry.ts`, `otp.tsx` (new), `mfa.tsx`, `index.ts`, `package.json`; `packages/design-tokens/src/product.css`; `packages/auth/src/client.ts` (leaving a page, and the reason in the address of the sign-in page)
- **Customer app:** all pages in `apps/app/app/(public)/`, `components/auth/statement-panel.tsx` (new), `components/workspace.tsx`, `settings/page.tsx`
- **Admin:** `app/sign-in/page.tsx`, `components/staff-panel.tsx` (new), `components/admin-shell.tsx`
- **Tests and rules:** `tests/e2e/auth.spec.ts` (new), `support.ts`, `ui.spec.ts`; `DESIGN.md`

Not changed: the session server code, the API, the database, the redirects, cookies, limits on attempts, production settings, and every accounting tool.

## 6. Screen sizes

36 states were photographed in the production build at 1440 × 900 and 390 × 844. The 12 main ones also at 1920 × 1080, 1366 × 768, 1024 × 768, 768 × 1024 and 360 × 800. In all 132 pictures nothing is cut off or wider than the screen, and no desktop size needs to scroll. The browser console had no errors.

## 7. Does it still work?

| Checked in the browser | How |
| --- | --- |
| Sign up, email link, first setup | Real accounts, real emails in the local mailbox |
| Sign in, wrong password, return to the page that was asked for | Real |
| Two-step: turn on, sign in, wrong code, turn off, lost phone | Real |
| Password reset, also with two-step on, and signing out everywhere | Real |
| Change of address through both mailboxes | Real |
| Invitation: accept, sign in first, unknown link | Real |
| Ended session, dead and incomplete links | Real |
| Admin: code step, no role, all staff roles, support access | Real |
| Typing, pasting, arrow keys and a new try in the code field | Real browser, the refusal given by the test |
| Too many attempts, service not reachable, account suspended | The server's answer given by the test. The limits and the suspension themselves are covered by the server's own tests, which were not run again because the server code is unchanged |

- Unit tests: 358 of 358. Types, lint, format and production build: passed.
- Browser tests: all 57 passed on the final code, 6 of them new. Not all in one run: in the last full run 54 passed, two failed and one was skipped. I had started the API by hand for that run without its test settings (mailbox, support access), which explains one failure and the skip. The other was the scrolling test, whose check was wrong and is corrected; see `UI_POLISH_REPORT.md`. All three then passed.
- The full run also found a real fault in this work: the sign-in screens were loaded with every page, which broke the size limit of two pages. That is fixed.

## 8. Accessibility

- The automatic check (WCAG 2.2 A and AA) passes on the pages and on the steps without an address, at 320 and 1440 px. It found one fault, a grey date that was too faint, which is fixed.
- Everything works with the keyboard, in reading order, with a visible focus.
- The code field is one field with one name. Errors are read out, and a result takes the focus.
- Each step names the browser tab.
- With reduced motion switched on, nothing moves.
- Not done: a test by a person with a screen reader.

## 9. What is left

- **Recovery codes** need work on the server first.
- **No button to send the confirmation email again.** The server has no such action.
- **"Contact support" has no address.** There is no support address in the settings of the app yet. It needs one before launch.
- Tested in Chrome. Safari and Firefox were not.
