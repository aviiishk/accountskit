import { expect, test } from '@playwright/test';
import { newEmail, openTool, setUp, signUp } from './support.ts';

test('code that takes over the tool frame cannot reach the session, the app or another site', async ({
  page,
}) => {
  await signUp(page, newEmail('isolate'));
  await setUp(page, 'Isolated Workspace', 'Isolated Company');
  const tool = await openTool(page);
  const reached = await tool.locator('body').evaluate(async () => {
    const attempt = async (f: () => Promise<unknown>) => {
      try {
        await f();
        return true;
      } catch {
        return false;
      }
    };
    return {
      api: await attempt(() => fetch('/api/v1/me')),
      apiThroughParent: await attempt(async () => {
        const r = await window.parent.fetch('/api/v1/me');
        if (!r.ok) throw new Error('refused');
      }),
      parentPage: await attempt(async () => window.parent.document.body.innerHTML),
      parentStorage: await attempt(async () => window.parent.localStorage.length),
      otherSite: await attempt(() => fetch('https://example.com/', { mode: 'no-cors' })),
    };
  });
  expect(reached).toEqual({
    api: false,
    apiThroughParent: false,
    parentPage: false,
    parentStorage: false,
    otherSite: false,
  });
});
