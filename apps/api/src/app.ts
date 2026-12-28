import { createHash, randomUUID } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createRemoteJWKSet, jwtVerify, SignJWT, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { ApiConfig } from '@accountskit/config';
import * as s from '@accountskit/contracts';
import { one, withActor, type Db, type Pool } from '@accountskit/database';
import {
  detectType,
  MAX_FILE_BYTES,
  signDownload,
  verifyDownload,
  type FileStorage,
} from '@accountskit/files';
import { invitationMail, type BillingProvider, type Mailer } from '@accountskit/integrations';
import { errorFields, type Logger } from '@accountskit/observability';
import * as core from '@accountskit/platform-core';
import { rateLimiter } from './rate-limit.ts';

export interface Deps {
  config: ApiConfig;
  pool: Pool;
  storage: FileStorage;
  logger: Logger;
  billing: BillingProvider | null;
  /** Null: invitations are not emailed, and the inviter shares the link. */
  mailer?: Mailer | null;
  rateLimit?: number;
}
/** `ownCode`: a recovery code counts too. It is enough for one's own two-step setting, never for platform permissions. */
type Env = { Variables: { requestId: string; actor: core.Actor; ownCode: boolean } };
type C = Context<Env>;

/**
 * A ticket lasts 8 to 12 hours. The end is rounded so that launches close together give the same ticket, and with it the
 * same address, which lets the browser reuse the tool's files.
 */
const ticketEnd = (now = Date.now() / 1000) => (Math.floor(now / 14_400) + 3) * 14_400;
/** After this long, platform staff enter a new code. Customers are not asked again. */
const STAFF_CODE_HOURS = 12;

export function createApp({ config, pool, storage, logger, billing, mailer = null, rateLimit = 300 }: Deps) {
  const app = new Hono<Env>();
  const secret = config.AUTH_JWT_SECRET ? new TextEncoder().encode(config.AUTH_JWT_SECRET) : null;
  const jwks: JWTVerifyGetKey | null = config.AUTH_JWKS_URL
    ? createRemoteJWKSet(new URL(config.AUTH_JWKS_URL))
    : null;
  const ticketKey = new TextEncoder().encode(config.TOOL_TICKET_SECRET);
  const limited = rateLimiter(rateLimit, 60_000);

  // ---- request id, safe headers, one structured log line per request
  app.use(async (c, next) => {
    const given = c.req.header('x-request-id');
    const requestId = given && /^[\w-]{8,64}$/.test(given) ? given : randomUUID();
    c.set('requestId', requestId);
    const start = performance.now();
    await next();
    c.header('x-request-id', requestId);
    c.header('x-content-type-options', 'nosniff');
    c.header('referrer-policy', 'no-referrer');
    c.header('content-security-policy', "default-src 'none'; frame-ancestors 'none'; sandbox");
    c.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    if (!c.res.headers.has('cache-control')) c.header('cache-control', 'no-store');
    logger.info('request', {
      requestId,
      method: c.req.method,
      route: routeOf(c),
      status: c.res.status,
      ms: Math.round(performance.now() - start),
    });
  });

  const fail = (
    c: C,
    status: number,
    code: string,
    message: string,
    details: s.ApiErrorBody['error']['details'] = null,
  ) =>
    c.json(
      { error: { code, message, requestId: c.get('requestId'), details } } satisfies s.ApiErrorBody,
      status as 400,
    );
  app.notFound((c) => fail(c, 404, 'NOT_FOUND', 'Not found.'));
  app.onError((e, c) => {
    if (e instanceof z.ZodError)
      return fail(
        c,
        400,
        'VALIDATION_FAILED',
        'Check the highlighted fields.',
        e.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    const known = e instanceof core.AppError ? e : core.fromDatabase(e);
    if (known) return fail(c, known.status, known.code, known.message);
    logger.error('unhandled error', { requestId: c.get('requestId'), route: routeOf(c), ...errorFields(e) });
    return fail(
      c,
      500,
      'INTERNAL',
      'Something went wrong. Try again, and quote the request ID if it continues.',
    );
  });

  app.use('/api/v1/*', (c, next) => {
    const upload = c.req.method === 'POST' && /^\/api\/v1\/workspaces\/[^/]+\/files$/.test(c.req.path);
    // 200 lines with long descriptions are more than any other request holds.
    const invoice = /^\/api\/v1\/workspaces\/[^/]+\/companies\/[^/]+\/invoices/.test(c.req.path);
    // Thousands of documents from two files, compared as one.
    const paper = /^\/api\/v1\/workspaces\/[^/]+\/companies\/[^/]+\/workpapers/.test(c.req.path);
    return bodyLimit({
      maxSize: upload
        ? MAX_FILE_BYTES + 64 * 1024
        : paper
          ? 8 * 1024 * 1024
          : invoice
            ? 512 * 1024
            : 64 * 1024,
      onError: (ctx) => fail(ctx as C, 413, 'TOO_LARGE', 'This is too large.'),
    })(c, next);
  });

  // ---- public: health, provider webhooks, signed downloads
  app.get('/api/v1/health/live', (c) => c.json({ status: 'ok' }));
  app.get('/api/v1/health/ready', async (c) => {
    try {
      await pool.query('select 1');
      return c.json({ status: 'ok' });
    } catch (e) {
      logger.error('not ready', errorFields(e));
      return c.json({ status: 'unavailable' }, 503);
    }
  });
  app.post('/api/v1/webhooks/billing', async (c) => {
    if (!billing) return fail(c, 404, 'NOT_FOUND', 'Not found.');
    const event = billing.verify(await c.req.text(), c.req.header('x-accountskit-signature'));
    if (!event) return fail(c, 401, 'BAD_SIGNATURE', 'The signature is not valid.');
    const r = await one<{ fresh: boolean }>(pool, 'select ak.record_webhook($1, $2, $3, $4) as fresh', [
      billing.key,
      event.id,
      event.type,
      JSON.stringify(event),
    ]);
    return c.json({ received: true, duplicate: !r!.fresh });
  });

  // ---- everything below needs a verified user
  app.use('/api/v1/*', async (c, next) => {
    const token = /^Bearer (\S+)$/.exec(c.req.header('authorization') ?? '')?.[1];
    if (!token) return fail(c, 401, 'UNAUTHENTICATED', 'Sign in to continue.');
    let claims: JWTPayload;
    try {
      const options = {
        issuer: config.AUTH_ISSUER,
        audience: 'authenticated',
        requiredClaims: ['sub', 'exp'],
      };
      claims = secret
        ? (await jwtVerify(token, secret, { ...options, algorithms: ['HS256'] })).payload
        : (await jwtVerify(token, jwks!, { ...options, algorithms: ['ES256', 'RS256', 'EdDSA'] })).payload;
    } catch {
      return fail(c, 401, 'UNAUTHENTICATED', 'Your session has expired. Sign in again.');
    }
    const actor = z
      .object({
        sub: z.uuid(),
        email: z.email(),
        aal: z.string().default('aal1'),
        amr: z.array(z.looseObject({ method: z.string(), timestamp: z.number() })).catch([]),
        is_anonymous: z.literal(false).default(false),
      })
      .safeParse(claims);
    if (!actor.success) return fail(c, 401, 'UNAUTHENTICATED', 'Sign in with an email account.');
    const wait = limited(actor.data.sub);
    if (wait) {
      c.header('retry-after', String(wait));
      return fail(c, 429, 'RATE_LIMITED', 'Too many requests. Wait a moment and try again.');
    }
    const { sub, email, aal, amr } = actor.data;
    const recent = (...methods: string[]) => {
      const at = Math.max(0, ...amr.filter((a) => methods.includes(a.method)).map((a) => a.timestamp));
      return aal === 'aal2' && Date.now() / 1000 - at < STAFF_CODE_HOURS * 3600;
    };
    const recentCode = recent('totp');
    c.set('ownCode', recent('totp', 'mfa/recovery_code'));
    c.set('actor', { id: sub, email: email.toLowerCase(), aal, recentCode });
    return next();
  });

  /** One transaction per request, in this user's row-level security context. Changes and their audit events commit together. */
  const run = <T>(
    c: C,
    fn: (db: Db, actor: core.Actor) => Promise<T>,
    secondFactor = c.get('actor').recentCode,
  ): Promise<T> => {
    const actor = c.get('actor');
    return withActor(
      pool,
      // The database counts a second factor only while it is recent; only platform permissions depend on it there.
      { userId: actor.id, aal: secondFactor ? 'aal2' : 'aal1', requestId: c.get('requestId') },
      async (db) => {
        await core.requireActiveUser(db, actor);
        return fn(db, actor);
      },
    );
  };
  const uuid = (c: C, name: string) => {
    const v = c.req.param(name);
    if (!v || !s.id.safeParse(v).success) throw core.notFound();
    return v;
  };
  const slug = (c: C) => c.req.param('slug') ?? '';
  const body = async <T extends z.ZodType>(c: C, schema: T): Promise<z.output<T>> => {
    if (!c.req.header('content-type')?.startsWith('application/json'))
      throw new core.AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send JSON.');
    let json: unknown;
    try {
      json = await c.req.json();
    } catch {
      throw new core.AppError(400, 'VALIDATION_FAILED', 'The request is not valid JSON.');
    }
    return schema.parse(json);
  };
  const query = <T extends z.ZodType>(c: C, schema: T): z.output<T> =>
    schema.parse(Object.fromEntries(Object.entries(c.req.query()).filter(([, v]) => v !== '')));

  // ---- account
  app.get('/api/v1/me', async (c) => c.json(await run(c, core.getMe)));
  app.patch('/api/v1/me', async (c) => {
    const b = await body(c, s.updateMe);
    await run(c, (db, a) => core.updateMe(db, a, b.fullName));
    return c.body(null, 204);
  });
  app.put('/api/v1/me/two-step', async (c) => {
    const b = await body(c, s.setTwoStep);
    await run(c, (db) => core.setTwoStep(db, b.enabled), c.get('ownCode'));
    return c.body(null, 204);
  });
  app.get('/api/v1/notifications', async (c) => {
    const q = query(c, s.page);
    return c.json(await run(c, (db, a) => core.listNotifications(db, a, q)));
  });
  app.post('/api/v1/notifications/read', async (c) => {
    const b = await body(c, s.markRead);
    await run(c, (db, a) => core.markRead(db, a, b.ids));
    return c.body(null, 204);
  });
  app.get('/api/v1/notifications/preferences', async (c) => c.json(await run(c, core.getPreferences)));
  app.put('/api/v1/notifications/preferences', async (c) => {
    const b = await body(c, s.setPreference);
    await run(c, (db, a) => core.setPreference(db, a, b.type, b.inApp));
    return c.body(null, 204);
  });
  app.post('/api/v1/invitations/accept', async (c) => {
    const b = await body(c, s.acceptInvitation);
    return c.json(await run(c, (db) => core.accept(db, b)));
  });

  // ---- workspaces
  app.post('/api/v1/workspaces', async (c) => {
    const b = await body(c, s.createWorkspace);
    return c.json(await run(c, (db) => core.createWorkspace(db, b.name)), 201);
  });
  app.patch('/api/v1/workspaces/:ws', async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.updateWorkspace);
    await run(c, (db) => core.renameWorkspace(db, ws, b.name));
    return c.body(null, 204);
  });
  app.post('/api/v1/workspaces/:ws/leave', async (c) => {
    const ws = uuid(c, 'ws');
    await run(c, (db) => core.leaveWorkspace(db, ws));
    return c.body(null, 204);
  });
  app.get('/api/v1/workspaces/:ws/overview', async (c) =>
    c.json(
      await run(c, (db) => core.getOverview(db, uuid(c, 'ws'), config.WORKSPACE_STORAGE_MB * 1024 * 1024)),
    ),
  );
  app.get('/api/v1/workspaces/:ws/usage', async (c) => {
    const q = query(c, s.trendQuery);
    return c.json(await run(c, (db) => core.getUsage(db, uuid(c, 'ws'), q)));
  });
  app.post('/api/v1/workspaces/:ws/companies', async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.createCompany);
    return c.json(await run(c, (db, a) => core.createCompanyIn(db, a, ws, b)), 201);
  });
  app.patch('/api/v1/workspaces/:ws/companies/:company', async (c) => {
    const ws = uuid(c, 'ws'),
      company = uuid(c, 'company'),
      b = await body(c, s.updateCompany);
    await run(c, (db) => core.updateCompanyIn(db, ws, company, b));
    return c.body(null, 204);
  });
  app.get('/api/v1/workspaces/:ws/members', async (c) =>
    c.json(await run(c, (db) => core.listMembers(db, uuid(c, 'ws')))),
  );
  app.patch('/api/v1/workspaces/:ws/members/:member', async (c) => {
    const ws = uuid(c, 'ws'),
      member = uuid(c, 'member'),
      b = await body(c, s.updateMember);
    await run(c, (db, a) => core.updateMemberIn(db, a, ws, member, b));
    return c.body(null, 204);
  });
  app.get('/api/v1/workspaces/:ws/invitations', async (c) =>
    c.json(await run(c, (db) => core.listInvitations(db, uuid(c, 'ws')))),
  );
  /** Emails the link, and gives it to the inviter as well: the only moment at which it is known. */
  const sendInvitation = async (
    c: C,
    r: { id: string; token: string; workspace: string; inviter: string },
    b: { email: string; role: s.CustomerRole },
  ) => {
    // The token sits in the fragment, which browsers do not send to servers or in referrers.
    const url = `${config.APP_ORIGIN}/invite#${r.token}`;
    let emailed = false;
    if (mailer)
      try {
        // After the commit: a slow mail server must not hold a database connection, and the link works either way.
        await mailer.send(
          invitationMail({
            to: b.email,
            workspace: r.workspace,
            inviter: r.inviter,
            role: s.CUSTOMER_ROLES[b.role].name,
            url,
          }),
        );
        emailed = true;
      } catch (e) {
        logger.error('invitation email failed', { requestId: c.get('requestId'), ...errorFields(e) });
      }
    return c.json({ id: r.id, url, emailed }, 201);
  };
  app.post('/api/v1/workspaces/:ws/invitations', async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.createInvitation);
    return sendInvitation(c, await run(c, (db, a) => core.invite(db, a, ws, b)), b);
  });
  app.post('/api/v1/workspaces/:ws/invitations/:invitation/resend', async (c) => {
    const ws = uuid(c, 'ws'),
      inv = uuid(c, 'invitation');
    const r = await run(c, (db, a) => core.resendInvitation(db, a, ws, inv));
    return sendInvitation(c, r, r);
  });
  app.delete('/api/v1/workspaces/:ws/invitations/:invitation', async (c) => {
    const ws = uuid(c, 'ws'),
      inv = uuid(c, 'invitation');
    await run(c, (db) => core.withdrawInvitation(db, ws, inv));
    return c.body(null, 204);
  });
  app.get('/api/v1/workspaces/:ws/billing', async (c) =>
    c.json(await run(c, (db) => core.getBilling(db, uuid(c, 'ws'), billing !== null))),
  );
  app.get('/api/v1/workspaces/:ws/integrations', async (c) =>
    c.json(await run(c, (db) => core.listIntegrations(db, uuid(c, 'ws')))),
  );
  app.get('/api/v1/workspaces/:ws/audit', async (c) => {
    const q = query(c, s.auditQuery);
    return c.json(await run(c, (db) => core.searchAudit(db, uuid(c, 'ws'), q)));
  });

  // ---- tools
  app.get('/api/v1/workspaces/:ws/tools', async (c) =>
    c.json(await run(c, (db) => core.listTools(db, uuid(c, 'ws')))),
  );
  app.put('/api/v1/workspaces/:ws/tools/:slug/installation', async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.setInstallation);
    await run(c, (db, a) => core.setInstallation(db, a, ws, slug(c), b.enabled));
    return c.body(null, 204);
  });
  app.post('/api/v1/workspaces/:ws/tools/:slug/launch', async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.launchTool);
    const r = await run(c, (db, a) => core.launchTool(db, a, ws, slug(c), b.companyId));
    const ticket = await new SignJWT({ ws, co: b.companyId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(c.get('actor').id)
      .setAudience(`tool:${slug(c)}`)
      .setExpirationTime(ticketEnd())
      .sign(ticketKey);
    return c.json({ entryRoute: r.entryRoute, ticket });
  });

  // ---- documents
  app.get('/api/v1/workspaces/:ws/files', async (c) => {
    const q = query(c, s.fileQuery);
    return c.json(await run(c, (db) => core.listFiles(db, uuid(c, 'ws'), q)));
  });
  app.post('/api/v1/workspaces/:ws/files', async (c) => {
    const ws = uuid(c, 'ws');
    let form: Record<string, unknown>;
    try {
      form = await c.req.parseBody();
    } catch {
      throw new core.AppError(400, 'VALIDATION_FAILED', 'Send the file as form data.');
    }
    const file = form['file'];
    const companyId = form['companyId'] ? s.id.parse(form['companyId']) : null;
    if (!(file instanceof File) || file.size === 0)
      throw new core.AppError(400, 'VALIDATION_FAILED', 'Choose a file.');
    if (file.size > MAX_FILE_BYTES) throw new core.AppError(413, 'TOO_LARGE', 'Files can be up to 10 MB.');
    // Check permission before spending time on the content; addFile checks it again when it saves the row.
    await run(c, (db) => core.requireCompany(db, ws, companyId, 'documents.upload'));
    const data = new Uint8Array(await file.arrayBuffer());
    const name = cleanName(file.name);
    const mimeType = detectType(data, name);
    if (!mimeType)
      throw new core.AppError(
        415,
        'UNSUPPORTED_FILE',
        'This file type is not accepted, or the content does not match its name. Use PDF, XLSX, CSV, TXT, XML, PNG or JPG.',
      );
    const id = randomUUID();
    const objectKey = `${ws}/${id}`;
    await storage.put(objectKey, data, mimeType);
    try {
      await run(c, (db, a) =>
        core.addFile(
          db,
          a,
          {
            id,
            workspaceId: ws,
            companyId,
            objectKey,
            name,
            mimeType,
            sizeBytes: data.length,
            sha256: createHash('sha256').update(data).digest('hex'),
          },
          config.WORKSPACE_STORAGE_MB * 1024 * 1024,
        ),
      );
    } catch (e) {
      await storage.remove(objectKey).catch(() => logger.warn('orphaned object', { fileId: id }));
      throw e;
    }
    return c.json({ id }, 201);
  });
  app.post('/api/v1/workspaces/:ws/files/:file/download', async (c) => {
    const ws = uuid(c, 'ws'),
      file = uuid(c, 'file');
    await run(c, (db) => core.readableFile(db, ws, file, 'document.download_link'));
    return c.json({
      path: `/api/v1/workspaces/${ws}/files/${file}/content?token=${signDownload(config.SIGNING_SECRET, file, c.get('actor').id)}`,
    });
  });
  // The link is short-lived AND the person's access is checked again, so a leaked or stale link opens nothing.
  app.get('/api/v1/workspaces/:ws/files/:file/content', async (c) => {
    const ws = uuid(c, 'ws'),
      file = uuid(c, 'file');
    if (verifyDownload(config.SIGNING_SECRET, c.req.query('token') ?? '', c.get('actor').id) !== file)
      throw new core.AppError(403, 'LINK_EXPIRED', 'This download link has expired.');
    const f = await run(c, (db) => core.readableFile(db, ws, file));
    const data = await storage.get(f.objectKey);
    return c.body(data as Uint8Array<ArrayBuffer>, 200, {
      'content-type': f.mimeType,
      'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    });
  });
  app.delete('/api/v1/workspaces/:ws/files/:file', async (c) => {
    const ws = uuid(c, 'ws'),
      file = uuid(c, 'file');
    await run(c, (db) => core.deleteFile(db, ws, file));
    return c.body(null, 204);
  });

  // ---- Invoice to Accounting: every service call checks the tool, the company and the permission
  const I = '/api/v1/workspaces/:ws/companies/:company';
  const place = (c: C) => [uuid(c, 'ws'), uuid(c, 'company')] as const;
  app.get(`${I}/invoice-settings`, async (c) =>
    c.json(await run(c, (db) => core.getLedgerSettings(db, ...place(c)))),
  );
  app.put(`${I}/invoice-settings`, async (c) => {
    const at = place(c),
      b = await body(c, s.ledgerSettings);
    await run(c, (db, a) => core.saveLedgerSettings(db, a, ...at, b));
    return c.body(null, 204);
  });
  app.get(`${I}/invoices`, async (c) => {
    const q = query(c, s.invoiceQuery);
    return c.json(await run(c, (db) => core.listInvoices(db, ...place(c), q)));
  });
  app.post(`${I}/invoices`, async (c) => {
    const at = place(c),
      b = await body(c, s.createInvoice);
    return c.json(await run(c, (db, a) => core.addInvoice(db, a, ...at, b)), 201);
  });
  app.post(`${I}/invoices/export`, async (c) => {
    const at = place(c),
      b = await body(c, s.exportInvoices);
    return c.json(await run(c, (db, a) => core.exportInvoiceFiles(db, a, ...at, b)));
  });
  app.get(`${I}/invoices/register`, async (c) => {
    const q = query(c, s.registerQuery);
    return c.json(await run(c, (db) => core.invoiceRegister(db, ...place(c), q)));
  });
  app.get(`${I}/invoices/:invoice`, async (c) =>
    c.json(await run(c, (db) => core.getInvoice(db, ...place(c), uuid(c, 'invoice')))),
  );
  app.put(`${I}/invoices/:invoice`, async (c) => {
    const at = place(c),
      invoice = uuid(c, 'invoice'),
      b = await body(c, s.updateInvoice);
    return c.json(await run(c, (db, a) => core.saveInvoice(db, a, ...at, invoice, b)));
  });
  app.post(`${I}/invoices/:invoice/approve`, async (c) => {
    const at = place(c),
      invoice = uuid(c, 'invoice'),
      b = await body(c, s.approveInvoice);
    return c.json(await run(c, (db, a) => core.approve(db, a, ...at, invoice, b)));
  });
  app.post(`${I}/invoices/:invoice/reopen`, async (c) => {
    const at = place(c),
      invoice = uuid(c, 'invoice'),
      b = await body(c, s.reopenInvoice);
    await run(c, (db, a) => core.reopen(db, a, ...at, invoice, b.version));
    return c.body(null, 204);
  });
  app.delete(`${I}/invoices/:invoice`, async (c) => {
    const at = place(c),
      invoice = uuid(c, 'invoice');
    await run(c, (db, a) => core.removeInvoice(db, a, ...at, invoice));
    return c.body(null, 204);
  });

  // ---- working papers of the assistant tools
  const W = `${I}/workpapers`;
  const paper = (c: C) => [...place(c), uuid(c, 'paper')] as const;
  app.get(W, async (c) => {
    const q = query(c, s.workpaperQuery);
    return c.json(await run(c, (db) => core.listWorkpapers(db, ...place(c), q)));
  });
  app.post(W, async (c) => {
    const at = place(c),
      b = await body(c, s.createWorkpaper);
    return c.json(await run(c, (db, a) => core.addWorkpaper(db, a, ...at, b)), 201);
  });
  app.get(`${W}/:paper`, async (c) => c.json(await run(c, (db) => core.getWorkpaper(db, ...paper(c)))));
  app.patch(`${W}/:paper`, async (c) => {
    const at = paper(c),
      b = await body(c, s.updateWorkpaper);
    return c.json(await run(c, (db, a) => core.saveWorkpaper(db, a, ...at, b)));
  });
  for (const [path, to] of [
    ['finish', 'done'],
    ['reopen', 'open'],
  ] as const)
    app.post(`${W}/:paper/${path}`, async (c) => {
      const at = paper(c),
        b = await body(c, s.workpaperVersion);
      await run(c, (db, a) => core.moveWorkpaper(db, a, ...at, to, b.version));
      return c.body(null, 204);
    });
  app.post(`${W}/:paper/export`, async (c) => {
    const at = paper(c);
    return c.json(await run(c, (db, a) => core.exportWorkpaper(db, a, ...at)));
  });
  app.delete(`${W}/:paper`, async (c) => {
    const at = paper(c);
    await run(c, (db, a) => core.moveWorkpaper(db, a, ...at, 'deleted', null));
    return c.body(null, 204);
  });

  // ---- platform administration: every service call checks its own platform permission and the second factor
  const A = '/api/v1/admin';
  app.get(`${A}/overview`, async (c) => c.json(await run(c, core.admin.overview)));
  app.get(`${A}/trends`, async (c) => {
    const q = query(c, s.trendQuery);
    return c.json(await run(c, (db) => core.admin.trends(db, q)));
  });
  app.get(`${A}/users`, async (c) => {
    const q = query(c, s.searchPage);
    return c.json(await run(c, (db) => core.admin.listUsers(db, q)));
  });
  app.get(`${A}/users/:user`, async (c) =>
    c.json(await run(c, (db) => core.admin.getUser(db, uuid(c, 'user')))),
  );
  app.put(`${A}/users/:user/status`, async (c) => {
    const user = uuid(c, 'user'),
      b = await body(c, s.setStatus);
    await run(c, (db) => core.admin.setUserStatus(db, user, b.status, b.reason));
    return c.body(null, 204);
  });
  app.get(`${A}/workspaces`, async (c) => {
    const q = query(c, s.searchPage);
    return c.json(await run(c, (db) => core.admin.listWorkspaces(db, q)));
  });
  app.get(`${A}/workspaces/:ws`, async (c) =>
    c.json(await run(c, (db) => core.admin.getWorkspace(db, uuid(c, 'ws')))),
  );
  app.put(`${A}/workspaces/:ws/status`, async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.setStatus);
    await run(c, (db) => core.admin.setWorkspaceStatus(db, ws, b.status, b.reason));
    return c.body(null, 204);
  });
  app.put(`${A}/workspaces/:ws/entitlements`, async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.setEntitlement);
    await run(c, (db) => core.admin.overrideEntitlement(db, ws, b));
    return c.body(null, 204);
  });
  app.put(`${A}/workspaces/:ws/tools/:slug`, async (c) => {
    const ws = uuid(c, 'ws'),
      b = await body(c, s.setInstallation);
    await run(c, (db, a) => core.admin.setWorkspaceTool(db, a.id, ws, slug(c), b.enabled));
    return c.body(null, 204);
  });
  app.get(`${A}/tools`, async (c) => c.json(await run(c, core.admin.listRegistry)));
  app.post(`${A}/tools`, async (c) => {
    const b = await body(c, s.createTool);
    return c.json(await run(c, (db) => core.admin.addTool(db, b)), 201);
  });
  app.patch(`${A}/tools/:slug`, async (c) => {
    const b = await body(c, s.updateTool);
    await run(c, (db) => core.admin.changeTool(db, slug(c), b));
    return c.body(null, 204);
  });
  app.get(`${A}/access`, async (c) => c.json(await run(c, core.admin.listAssignments)));
  app.post(`${A}/access`, async (c) => {
    const b = await body(c, s.grantRole);
    await run(c, (db) => core.admin.grant(db, b.email, b.role, b.reason));
    return c.body(null, 204);
  });
  app.post(`${A}/access/:assignment/revoke`, async (c) => {
    const id = uuid(c, 'assignment'),
      b = await body(c, s.withReason);
    await run(c, (db) => core.admin.revoke(db, id, b.reason));
    return c.body(null, 204);
  });
  app.get(`${A}/audit`, async (c) => {
    const q = query(c, s.auditQuery);
    return c.json(await run(c, (db) => core.admin.platformAudit(db, q)));
  });
  app.get(`${A}/jobs`, async (c) => {
    const q = query(c, s.jobQuery);
    return c.json(await run(c, (db) => core.admin.listJobs(db, q)));
  });
  app.post(`${A}/jobs/:job/retry`, async (c) => {
    const job = uuid(c, 'job');
    await run(c, (db) => core.admin.retryJob(db, job));
    return c.body(null, 204);
  });

  app.use(`${A}/support/*`, async (c, next) =>
    config.SUPPORT_ACCESS_ENABLED
      ? next()
      : fail(
          c,
          404,
          'SUPPORT_ACCESS_DISABLED',
          'Support access is switched off until its customer consent policy is approved.',
        ),
  );
  app.get(`${A}/support/requests`, async (c) => c.json(await run(c, core.admin.listSupport)));
  app.post(`${A}/support/requests`, async (c) => {
    const b = await body(c, s.requestSupport);
    return c.json(
      await run(c, (db) => core.admin.requestSupport(db, b.workspaceId, b.reason, b.minutes)),
      201,
    );
  });
  app.post(`${A}/support/requests/:request/approve`, async (c) => {
    const id = uuid(c, 'request');
    await run(c, (db) => core.admin.approveSupport(db, id));
    return c.body(null, 204);
  });
  app.post(`${A}/support/requests/:request/revoke`, async (c) => {
    const id = uuid(c, 'request');
    await run(c, (db) => core.admin.revokeSupport(db, id));
    return c.body(null, 204);
  });
  app.get(`${A}/support/workspaces/:ws/documents`, async (c) => {
    const q = query(c, s.page);
    return c.json(await run(c, (db) => core.admin.supportDocuments(db, uuid(c, 'ws'), q)));
  });

  return app;
}

/** Paths without their ids, so that logs group well and hold no identifiers. */
const routeOf = (c: Context) => c.req.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ':id').slice(0, 200);
const cleanName = (name: string) =>
  (name.split(/[\\/]/).pop() ?? '')
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '')
    .trim()
    .slice(-200) || 'file';
