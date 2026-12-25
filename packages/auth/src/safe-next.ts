/** Only paths inside this app, so that a crafted link cannot send someone elsewhere after sign-in. */
export const safeNext = (next: string | null) =>
  next && /^\/(?![/\\])[\w\-./?=&%]*$/.test(next) ? next : '/';
