import { createSession } from '@accountskit/auth/server';

/** A separate cookie from the customer app: being signed in there does not sign anyone in here. */
export const session = createSession({
  name: 'ak_admin',
  actions: ['sign-in', 'sign-out', 'factors', 'enroll', 'verify'],
});
