import { createSession } from '@accountskit/auth/server';

export const session = createSession({
  name: 'ak_app',
  actions: [
    'sign-in',
    'sign-up',
    'resend',
    'sign-out',
    'confirm',
    'recover',
    'password',
    'email',
    'factors',
    'enroll',
    'verify',
    'recovery-codes',
    'two-step-off',
  ],
});
