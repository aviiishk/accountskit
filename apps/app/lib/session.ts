import { createSession } from '@accountskit/auth/server';

export const session = createSession({
  name: 'ak_app',
  actions: [
    'sign-in',
    'sign-up',
    'sign-out',
    'confirm',
    'recover',
    'password',
    'email',
    'factors',
    'enroll',
    'verify',
    'two-step-off',
  ],
});
