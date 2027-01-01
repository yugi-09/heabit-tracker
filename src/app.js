import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { openDatabase } from './db.js';
import * as auth from './auth.js';
import * as plans from './plans.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = resolve(__dirname, '..', 'public');
const DEFAULT_DB_PATH = resolve(__dirname, '..', 'data', 'heabit.db');

const SESSION_COOKIE = 'heabit_session';
const DEFAULT_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const DEFAULT_RATE_LIMITS = {
  checkEmail: { limit: 60, windowMs: 5 * 60 * 1000 },
  login: { limit: 30, windowMs: 5 * 60 * 1000 },
  register: { limit: 20, windowMs: 15 * 60 * 1000 },
};

const AUTH_BODY_LIMIT = 16 * 1024;
const PLAN_BODY_LIMIT = 512 * 1024;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
};

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' https://esm.sh",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://*.supabase.co",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

export class HttpError extends Error {
  constructor(status, message, { code = 'REQUEST_FAILED', fields, headers } = {}) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.headers = headers;
  }
}

function methodNotAllowed(allow) {
  return new HttpError(405, 'Method not allowed.', {
    code: 'METHOD_NOT_ALLOWED',
    headers: { Allow: allow },
  });
}

function parseCookies(header) {
  const result = {};
  if (!header) return result;
  for (const part of String(header).split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    const key = part.slice(0, index).trim();
    let value = part.slice(index + 1).trim();
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    try {
      result[key] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

function isJsonContentType(req) {
  const type = String(req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return type === 'application/json';
}

function readJsonBody(req, limit = AUTH_BODY_LIMIT) {
  if (!isJsonContentType(req)) {
    req.resume();
    return Promise.reject(
      new HttpError(415, 'Requests must be sent as JSON (Content-Type: application/json).', {
        code: 'UNSUPPORTED_MEDIA_TYPE',
      }),
    );
  }

  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) {
    req.resume();
    return Promise.reject(
      new HttpError(413, 'Request body is too large.', { code: 'PAYLOAD_TOO_LARGE' }),
    );
  }

  return new Promise((resolvePromise, rejectPromise) => {
    let settled = false;
    let size = 0;
    const chunks = [];

    const fail = (error) => {
      if (settled) return;
      settled = true;
      rejectPromise(error);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > limit) {
        req.resume();
        fail(new HttpError(413, 'Request body is too large.', { code: 'PAYLOAD_TOO_LARGE' }));
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        fail(new HttpError(400, 'Request body is required.', { code: 'INVALID_BODY' }));
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        settled = true;
        resolvePromise(parsed);
      } catch {
        fail(new HttpError(400, 'Request body must be valid JSON.', { code: 'INVALID_JSON' }));
      }
    });

    req.on('aborted', () => {
      fail(new HttpError(400, 'Request was interrupted.', { code: 'REQUEST_ABORTED' }));
    });

    req.on('error', () => {
      fail(new HttpError(400, 'Could not read the request body.', { code: 'REQUEST_ERROR' }));
    });
  });
}

function parsePositiveIntSegment(segment) {
  if (!/^(0|[1-9]\d{0,5})$/.test(segment)) return Number.NaN;
  return Number(segment);
}

function writeJson(res, status, body, headers = {}) {
  if (res.writableEnded) return;
  const payload = body === undefined ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
    ...headers,
  });
  res.end(payload);
}

function writeNoContent(res, headers = {}) {
  if (res.writableEnded) return;
  res.writeHead(204, { 'Cache-Control': 'no-store', ...headers });
  res.end();
}

function redirect(res, location, status = 302) {
  res.writeHead(status, {
    Location: location,
    'Cache-Control': 'no-store',
    'Content-Length': '0',
  });
  res.end();
}

async function serveFile(req, res, filePath, { status = 200, cacheControl = 'no-cache' } = {}) {
  let info;
  try {
    info = await stat(filePath);
  } catch (error) {
    if (error && (error.code === 'ENOENT' || error.code === 'ENOTDIR')) return false;
    throw error;
  }
  if (!info.isFile()) return false;

  const data = await readFile(filePath);
  const type = MIME_TYPES[extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': data.length,
    'Cache-Control': cacheControl,
  });
  res.end(req.method === 'HEAD' ? undefined : data);
  return true;
}

/**
 * Create the application: a Node HTTP server backed by SQLite.
 * No external server framework is required.
 */
export function createApp(options = {}) {
  const dbPath = options.dbPath ?? DEFAULT_DB_PATH;
  const supabaseUrl = options.supabaseUrl ?? process.env.SUPABASE_URL;
  const supabasePublishableKey =
    options.supabasePublishableKey ?? process.env.SUPABASE_PUBLISHABLE_KEY;
  const validateAccessToken = options.validateAccessToken;
  const secureCookies = Boolean(options.secureCookies);
  const sessionTtlMs = options.sessionTtlMs ?? DEFAULT_SESSION_TTL_MS;
  const rateLimits = {
    checkEmail: { ...DEFAULT_RATE_LIMITS.checkEmail, ...(options.rateLimits?.checkEmail || {}) },
    login: { ...DEFAULT_RATE_LIMITS.login, ...(options.rateLimits?.login || {}) },
    register: { ...DEFAULT_RATE_LIMITS.register, ...(options.rateLimits?.register || {}) },
  };

  const store = options.store ?? openDatabase(dbPath);

  const rateBuckets = new Map();

  function useSecureCookie(req) {
    return secureCookies || Boolean(req.socket.encrypted);
  }

  function sessionCookie(token, maxAgeSeconds, req) {
    const parts = [
      `${SESSION_COOKIE}=${token}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      `Max-Age=${maxAgeSeconds}`,
    ];
    if (useSecureCookie(req)) parts.push('Secure');
    return parts.join('; ');
  }

  function clearSessionCookie(req) {
    const parts = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0'];
    if (useSecureCookie(req)) parts.push('Secure');
    return parts.join('; ');
  }

  function getAuth(req) {
    const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
    if (!token || token.length < 20 || token.length > 200) return null;
    const tokenHash = auth.hashToken(token);
    const row = store.findSessionUser(tokenHash, Date.now());
    if (!row) return null;
    return { user: auth.toPublicUser(row), tokenHash };
  }

  async function requireAuth(req) {
    const header = String(req.headers.authorization || '');
    const match = /^Bearer ([A-Za-z0-9._~+\/=-]+)$/.exec(header);
    if (!match) {
      throw new HttpError(401, 'Please log in to continue.', { code: 'UNAUTHENTICATED' });
    }
    if (validateAccessToken) {
      const user = await validateAccessToken(match[1]);
      if (!user?.id) {
        throw new HttpError(401, 'Please log in to continue.', { code: 'UNAUTHENTICATED' });
      }
      return {
        user: {
          id: String(user.id),
          name: user.name || user.user_metadata?.full_name || '',
          email: user.email || '',
        },
        accessToken: match[1],
      };
    }
    if (!supabaseUrl || !supabasePublishableKey) {
      throw new HttpError(503, 'Authentication is not configured.', {
        code: 'AUTH_NOT_CONFIGURED',
      });
    }
    let response;
    try {
      response = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${match[1]}`,
          apikey: supabasePublishableKey,
        },
      });
    } catch {
      throw new HttpError(503, 'Authentication service is unavailable.', {
        code: 'AUTH_UNAVAILABLE',
      });
    }
    if (response.status === 401 || response.status === 403) {
      throw new HttpError(401, 'Please log in to continue.', { code: 'UNAUTHENTICATED' });
    }
    if (!response.ok) {
      throw new HttpError(503, 'Authentication service is unavailable.', {
        code: 'AUTH_UNAVAILABLE',
      });
    }
    const user = await response.json();
    if (!user?.id) {
      throw new HttpError(401, 'Please log in to continue.', { code: 'UNAUTHENTICATED' });
    }
    return {
      user: {
        id: String(user.id),
        name: user.user_metadata?.full_name || user.email?.split('@')[0] || '',
        email: user.email || '',
      },
      accessToken: match[1],
    };
  }

  function startSession(req, res, userId) {
    const token = auth.newSessionToken();
    const tokenHash = auth.hashToken(token);
    const now = Date.now();
    store.deleteExpiredSessions(now);
    store.createSession({
      tokenHash,
      userId,
      expiresAt: now + sessionTtlMs,
      createdAt: new Date(now).toISOString(),
    });
    res.setHeader('Set-Cookie', sessionCookie(token, Math.floor(sessionTtlMs / 1000), req));
  }

  function enforceRateLimit(req, bucketName) {
    const { limit, windowMs } = rateLimits[bucketName];
    if (!limit || limit <= 0) return;

    const now = Date.now();
    const key = `${bucketName}:${req.socket.remoteAddress || 'unknown'}`;
    let bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
    }
    bucket.count += 1;

    if (rateBuckets.size > 2000) {
      for (const [bucketKey, entry] of rateBuckets) {
        if (entry.resetAt <= now) rateBuckets.delete(bucketKey);
      }
    }

    if (bucket.count > limit) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      throw new HttpError(
        429,
        `Too many attempts. Please wait ${retryAfter} seconds and try again.`,
        { code: 'RATE_LIMITED', headers: { 'Retry-After': String(retryAfter) } },
      );
    }
  }

  function assertSameOrigin(req) {
    if (req.headers['sec-fetch-site'] === 'cross-site') {
      throw new HttpError(403, 'Cross-site requests are not allowed.', { code: 'BAD_ORIGIN' });
    }
    const origin = req.headers.origin;
    if (!origin) return;
    let originHost;
    try {
      originHost = new URL(origin).host;
    } catch {
      throw new HttpError(403, 'Invalid request origin.', { code: 'BAD_ORIGIN' });
    }
    if (originHost !== req.headers.host) {
      throw new HttpError(403, 'This request came from another site and was blocked.', {
        code: 'BAD_ORIGIN',
      });
    }
  }

  async function handleAuthRoutes(req, res, pathname, method) {
    if (pathname === '/api/auth/check-email') {
      if (method !== 'POST') throw methodNotAllowed('POST');
      enforceRateLimit(req, 'checkEmail');
      const body = await readJsonBody(req);
      const emailCheck = auth.validateEmail(body?.email);
      if (!emailCheck.ok) {
        throw new HttpError(400, emailCheck.error, {
          code: 'VALIDATION_ERROR',
          fields: { email: emailCheck.error },
        });
      }
      const user = store.findUserByEmail(emailCheck.value);
      if (user) {
        return writeJson(res, 200, { exists: true, firstName: auth.firstNameOf(user.name) });
      }
      return writeJson(res, 200, { exists: false });
    }

    if (pathname === '/api/auth/register') {
      if (method !== 'POST') throw methodNotAllowed('POST');
      enforceRateLimit(req, 'register');
      const body = await readJsonBody(req);
      const fields = {};
      const nameCheck = auth.validateName(body?.name);
      if (!nameCheck.ok) fields.name = nameCheck.error;
      const emailCheck = auth.validateEmail(body?.email);
      if (!emailCheck.ok) fields.email = emailCheck.error;
      const passwordCheck = auth.validatePassword(body?.password);
      if (!passwordCheck.ok) fields.password = passwordCheck.error;

      if (Object.keys(fields).length > 0) {
        throw new HttpError(400, 'Please check the details you entered.', {
          code: 'VALIDATION_ERROR',
          fields,
        });
      }

      if (store.findUserByEmail(emailCheck.value)) {
        throw new HttpError(409, 'An account with this email already exists. Please log in instead.', {
          code: 'EMAIL_TAKEN',
          fields: { email: 'This email is already registered.' },
        });
      }

      const passwordHash = await auth.hashPassword(passwordCheck.value);
      const nowIso = new Date().toISOString();

      let created;
      try {
        created = store.createUser({
          name: nameCheck.value,
          email: emailCheck.value,
          passwordHash,
          createdAt: nowIso,
        });
      } catch (error) {
        if (/UNIQUE constraint failed/i.test(String(error?.message))) {
          throw new HttpError(409, 'An account with this email already exists. Please log in instead.', {
            code: 'EMAIL_TAKEN',
            fields: { email: 'This email is already registered.' },
          });
        }
        throw error;
      }

      startSession(req, res, created.id);
      return writeJson(res, 201, {
        user: auth.toPublicUser(store.findUserById(created.id)),
      });
    }

    if (pathname === '/api/auth/login') {
      if (method !== 'POST') throw methodNotAllowed('POST');
      enforceRateLimit(req, 'login');
      const body = await readJsonBody(req);
      const fields = {};
      const emailCheck = auth.validateEmail(body?.email);
      if (!emailCheck.ok) fields.email = emailCheck.error;
      if (typeof body?.password !== 'string' || body.password.length === 0) {
        fields.password = 'Please enter your password.';
      } else if (body.password.length > auth.PASSWORD_MAX) {
        fields.password = 'That password is too long.';
      }

      if (Object.keys(fields).length > 0) {
        throw new HttpError(400, 'Please enter your email and password.', {
          code: 'VALIDATION_ERROR',
          fields,
        });
      }

      const user = store.findUserByEmail(emailCheck.value);
      if (!user) {
        throw new HttpError(404, 'No account found for this email. Please create an account first.', {
          code: 'ACCOUNT_NOT_FOUND',
          fields: { email: 'No account is registered with this email.' },
        });
      }

      const passwordOk = await auth.verifyPassword(body.password, user.password_hash);
      if (!passwordOk) {
        throw new HttpError(401, 'That password does not match this account. Please try again.', {
          code: 'INVALID_PASSWORD',
          fields: { password: 'Incorrect password. Please try again.' },
        });
      }

      startSession(req, res, Number(user.id));
      return writeJson(res, 200, { user: auth.toPublicUser(user) });
    }

    if (pathname === '/api/auth/logout') {
      if (method !== 'POST') throw methodNotAllowed('POST');
      const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
      if (token) store.deleteSession(auth.hashToken(token));
      res.setHeader('Set-Cookie', clearSessionCookie(req));
      return writeNoContent(res);
    }

    if (pathname === '/api/auth/me') {
      if (method !== 'GET') throw methodNotAllowed('GET');
      const session = await requireAuth(req);
      return writeJson(res, 200, { user: session.user });
    }

    return false;
  }

  async function handlePlanRoutes(req, res, pathname, method) {
    const match = /^\/api\/plans\/([^/]+)\/([^/]+)$/.exec(pathname);
    if (!match) return false;

    let session;
    const year = parsePositiveIntSegment(match[1]);
    const month = parsePositiveIntSegment(match[2]);

    if (!plans.isValidYearMonth(year, month)) {
      throw new HttpError(
        400,
        `Plans are available for months from January ${plans.MIN_YEAR} to December ${plans.MAX_YEAR}.`,
        { code: 'INVALID_MONTH' },
      );
    }

    if (method === 'GET') {
      session = await requireAuth(req);
      const saved = await store.getPlan(session.user.id, year, month, session.accessToken);
      return writeJson(res, 200, plans.buildPlanResponse(session.user, year, month, saved));
    }

    if (method === 'PUT') {
      const days = plans.daysInMonth(year, month);
      const body = await readJsonBody(req, PLAN_BODY_LIMIT);
      session = await requireAuth(req);
      const checked = plans.validatePlanPayload(body, days);
      if (!checked.ok) {
        throw new HttpError(422, checked.error, {
          code: 'INVALID_PLAN',
          fields: checked.fields,
        });
      }
      const nowIso = new Date().toISOString();
      const saved = await store.savePlan(
        session.user.id,
        year,
        month,
        checked.value,
        nowIso,
        session.accessToken,
      );
      return writeJson(res, 200, plans.buildPlanResponse(session.user, year, month, saved));
    }

    throw methodNotAllowed('GET, PUT');
  }

  async function handleApi(req, res, pathname) {
    const method = req.method || 'GET';
    if (method !== 'GET' && method !== 'HEAD') assertSameOrigin(req);

    if (pathname === '/api/config') {
      if (method !== 'GET') throw methodNotAllowed('GET');
      if (!supabaseUrl || !supabasePublishableKey) {
        throw new HttpError(503, 'Authentication is not configured.', {
          code: 'AUTH_NOT_CONFIGURED',
        });
      }
      return writeJson(res, 200, {
        url: supabaseUrl,
        publishableKey: supabasePublishableKey,
      });
    }

    if (pathname.startsWith('/api/auth/')) {
      throw new HttpError(404, 'API route not found.', { code: 'NOT_FOUND' });
    }

    if (pathname.startsWith('/api/plans/')) {
      const handled = await handlePlanRoutes(req, res, pathname, method);
      if (handled !== false) return;
    }

    throw new HttpError(404, 'API route not found.', { code: 'NOT_FOUND' });
  }

  async function serveStatic(req, res, pathname) {
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return false;
    }
    if (decoded.includes('\0')) return false;

    const relative = decoded.replace(/^\/+/, '');
    if (!relative) return false;
    const segments = relative.split(/[\\/]/);
    if (segments.some((segment) => segment === '' || segment === '.' || segment === '..' || segment.startsWith('.'))) {
      return false;
    }

    const target = resolve(PUBLIC_DIR, relative);
    if (target !== PUBLIC_DIR && !target.startsWith(PUBLIC_DIR + sep)) return false;

    const extension = extname(target).toLowerCase();
    const cacheControl = extension === '.woff2' || extension === '.svg' ? 'public, max-age=86400' : 'no-cache';
    return serveFile(req, res, target, { cacheControl });
  }

  async function route(req, res) {
    let url;
    try {
      url = new URL(req.url || '/', 'http://localhost');
    } catch {
      throw new HttpError(400, 'Invalid request URL.', { code: 'BAD_REQUEST' });
    }

    const pathname = url.pathname;
    const method = req.method || 'GET';

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname);
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      throw new HttpError(405, 'Method not allowed.', { code: 'METHOD_NOT_ALLOWED' });
    }

    if (pathname === '/' || pathname === '/index.html') {
      if (await serveFile(req, res, join(PUBLIC_DIR, 'index.html'))) return;
      throw new Error('Missing public/index.html');
    }

    if (pathname === '/app' || pathname === '/app.html') {
      if (await serveFile(req, res, join(PUBLIC_DIR, 'app.html'))) return;
      throw new Error('Missing public/app.html');
    }

    if (await serveStatic(req, res, pathname)) return;

    if (await serveFile(req, res, join(PUBLIC_DIR, '404.html'), { status: 404 })) return;
    throw new HttpError(404, 'Page not found.', { code: 'NOT_FOUND' });
  }

  function handleRequestError(error, req, res) {
    if (res.headersSent) {
      res.destroy();
      return;
    }

    if (error instanceof HttpError) {
      const headers = { ...(error.headers || {}) };
      if (error.code === 'UNAUTHENTICATED') {
        headers['Set-Cookie'] = clearSessionCookie(req);
      }
      if (!req.complete) req.resume();
      const payload = { error: error.message, code: error.code };
      if (error.fields) payload.fields = error.fields;
      writeJson(res, error.status, payload, headers);
      return;
    }

    console.error('[ill-do-it-now] Unhandled request error:', error);
    if (!req.complete) req.resume();
    writeJson(res, 500, {
      error: 'Something went wrong on our side. Please try again.',
      code: 'INTERNAL_ERROR',
    });
  }

  const server = createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);

    route(req, res).catch((error) => handleRequestError(error, req, res));
  });

  return {
    server,
    store,
    close() {
      store.close();
    },
  };
}
