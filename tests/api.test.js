import test from 'node:test';
import assert from 'node:assert/strict';

import { createApp } from '../src/application.js';

/* Helpers ----------------------------------------------------------- */

async function startServer(t, options = {}) {
  const app = createApp({
    dbPath: ':memory:',
    validateAccessToken: async (token) => {
      if (!token.startsWith('test-access-')) return null;
      try {
        return JSON.parse(Buffer.from(token.slice('test-access-'.length), 'base64url').toString());
      } catch {
        return null;
      }
    },
    ...options,
  });
  await new Promise((resolve, reject) => {
    app.server.once('error', reject);
    app.server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = app.server.address();

  t.after(async () => {
    await new Promise((resolve) => {
      app.server.close(() => resolve());
      app.server.closeAllConnections?.();
    });
    app.close();
  });

  return { app, baseUrl: `http://127.0.0.1:${port}` };
}

async function request(baseUrl, path, options = {}) {
  const {
    method = 'GET',
    body,
    cookie,
    headers = {},
    redirect = 'manual',
    raw = false,
    omitContentType = false,
  } = options;

  const finalHeaders = { Accept: 'application/json', ...headers };
  if (cookie?.startsWith('Bearer ')) finalHeaders.Authorization = cookie;
  else if (cookie) finalHeaders.Cookie = cookie;

  let payload;
  if (body !== undefined) {
    if (!omitContentType) finalHeaders['Content-Type'] ??= 'application/json';
    payload = raw ? body : JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: finalHeaders,
    body: payload,
    redirect,
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  return { res, status: res.status, data, text, headers: res.headers };
}

function readSessionCookie(res) {
  const cookies = typeof res.headers.getSetCookie === 'function'
    ? res.headers.getSetCookie()
    : [res.headers.get('set-cookie')].filter(Boolean);
  const joined = cookies.join(' | ');
  const match = /heabit_session=([^;]*)/.exec(joined);
  return {
    raw: joined,
    token: match ? match[1] : '',
    header: match ? `heabit_session=${match[1]}` : '',
  };
}

function defaultRegister(overrides = {}) {
  return {
    name: 'Yugandhar P',
    email: 'yugandhar@example.com',
    password: 'correct-horse-42',
    ...overrides,
  };
}

async function register(baseUrl, overrides = {}) {
  const payload = defaultRegister(overrides);
  const id = globalThis.crypto.randomUUID();
  const name = payload.name.trim().replace(/\s+/g, ' ');
  const email = payload.email.trim().toLowerCase();
  const token = `test-access-${Buffer.from(JSON.stringify({ id, name, email })).toString('base64url')}`;
  const user = { id, name, email, createdAt: new Date().toISOString() };
  return {
    status: 201,
    data: { user },
    cookie: `Bearer ${token}`,
    token,
    payload,
  };
}

function planPayload(days, overrides = {}) {
  return {
    name: 'Yugandhar P',
    focus: 'Show up',
    habits: [
      { name: 'Drink 2L water', done: Array.from({ length: days }, (_, i) => i < 4) },
      { name: 'Read 20 pages', done: Array.from({ length: days }, (_, i) => i % 3 === 0) },
    ],
    sleep: Array.from({ length: days }, (_, i) => (i < 2 ? 8 : i === 2 ? 6 : null)),
    notes: 'A good month so far.',
    goals: [
      { text: 'Read 4 books', done: true },
      { text: 'Move every day', done: false },
    ],
    ...overrides,
  };
}

/* Pages, static files and headers ----------------------------------- */

test('serves the auth page, static assets, security headers and friendly 404s', async (t) => {
  const { baseUrl } = await startServer(t);

  const home = await request(baseUrl, '/');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(home.text, /I'll Do It Now\./);
  assert.match(home.text, /id="loginEmailForm"/);
  assert.match(home.text, /id="forgotPasswordBtn"/);
  assert.match(home.text, /id="otpPanel"/);
  assert.match(home.text, /id="recoveryPasswordPanel"/);
  assert.match(home.text, /id="forgotPasswordBtn"/);
  assert.match(home.text, /id="recoveryPasswordForm"/);
  assert.match(home.text, /id="recoveryPasswordSubmitBtn"/);
  assert.match(home.text, /id="otpToken"/);
  assert.match(home.text, /id="recoveryNewPassword"/);
  assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.equal(home.headers.get('referrer-policy'), 'same-origin');

  const appPage = await request(baseUrl, '/app');
  assert.equal(appPage.status, 200);
  assert.match(appPage.text, /id="changePasswordBtn"/);
  assert.match(appPage.text, /id="changePasswordDialog"/);
  assert.match(appPage.text, /id="changePasswordForm"/);
  assert.match(appPage.text, /id="changePasswordNew"/);
  assert.match(appPage.text, /id="changePasswordConfirm"/);

  const appWithoutSession = await request(baseUrl, '/app');
  assert.equal(appWithoutSession.status, 200);
  assert.match(appWithoutSession.text, /Opening your planner/);

  const favicon = await request(baseUrl, '/favicon.svg');
  assert.equal(favicon.status, 200);
  assert.match(favicon.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(favicon.text, /<svg/);

  const css = await request(baseUrl, '/css/base.css');
  assert.equal(css.status, 200);
  assert.match(css.headers.get('content-type'), /text\/css/);

  const js = await request(baseUrl, '/js/calendar.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /text\/javascript/);

  const authJs = await request(baseUrl, '/js/auth.js');
  assert.equal(authJs.status, 200);
  assert.match(authJs.text, /PASSWORD_RECOVERY/);
  assert.match(authJs.text, /redirectTo: `\$\{window\.location\.origin\}\/`/);
  assert.match(authJs.text, /function isRecoveryUrl/);
  assert.match(authJs.text, /hash\.get\('type'\) === 'recovery'/);

  const font = await request(baseUrl, '/fonts/dm-sans-latin-wght.woff2');
  assert.equal(font.status, 200);
  assert.match(font.headers.get('content-type'), /font\/woff2/);
  assert.match(font.headers.get('cache-control'), /public/);

  const missingPage = await request(baseUrl, '/not-a-real-page');
  assert.equal(missingPage.status, 404);
  assert.match(missingPage.headers.get('content-type'), /text\/html/);
  assert.match(missingPage.text, /This page slipped away/);

  const traversal = await request(baseUrl, '/css/%2e%2e/%2e%2e/package.json');
  assert.equal(traversal.status, 404);
  assert.doesNotMatch(traversal.text, /"scripts"/);

  const missingApi = await request(baseUrl, '/api/does-not-exist');
  assert.equal(missingApi.status, 404);
  assert.equal(missingApi.data.code, 'NOT_FOUND');

  const anonymousMe = await request(baseUrl, '/api/auth/me');
  assert.equal(anonymousMe.status, 404);
  assert.equal(anonymousMe.data.code, 'NOT_FOUND');

  const anonymousPlan = await request(baseUrl, '/api/plans/2027/1');
  assert.equal(anonymousPlan.status, 401);
  assert.equal(anonymousPlan.data.code, 'UNAUTHENTICATED');
});

/* Registration, sessions, logout ------------------------------------ */

test('custom auth endpoints and password tables are gone', async (t) => {
  const { app, baseUrl } = await startServer(t);

  assert.equal((await request(baseUrl, '/api/auth/register', { method: 'POST', body: {} })).status, 404);
  assert.equal((await request(baseUrl, '/api/auth/login', { method: 'POST', body: {} })).status, 404);
  assert.equal((await request(baseUrl, '/api/auth/me')).status, 404);

  const usersTable = app.store.raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  const sessionsTable = app.store.raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'sessions'")
    .get();
  assert.equal(usersTable, undefined);
  assert.equal(sessionsTable, undefined);
});

/* Request hardening -------------------------------------------------- */

test('mutating API requests require JSON and same-origin headers', async (t) => {
  const { baseUrl } = await startServer(t);
  const body = { email: 'someone@example.com' };

  const plainText = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body: body,
    raw: true,
    headers: { 'Content-Type': 'text/plain' },
  });
  assert.equal(plainText.status, 415);
  assert.equal(plainText.data.code, 'UNSUPPORTED_MEDIA_TYPE');

  const formEncoded = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body: 'email=someone%40example.com',
    raw: true,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(formEncoded.status, 415);

  const noType = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body,
    raw: true,
    omitContentType: true,
  });
  assert.equal(noType.status, 415);

  const badJson = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body: '{bad json',
    raw: true,
  });
  assert.equal(badJson.status, 400);
  assert.equal(badJson.data.code, 'INVALID_JSON');

  const emptyBody = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body: '',
    raw: true,
  });
  assert.equal(emptyBody.status, 400);
  assert.equal(emptyBody.data.code, 'INVALID_BODY');

  const emptyWithoutType = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body: '',
    raw: true,
    omitContentType: true,
  });
  assert.equal(emptyWithoutType.status, 415);

  const crossOrigin = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body,
    headers: { Origin: 'http://evil.example' },
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.data.code, 'BAD_ORIGIN');

  const crossSite = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body,
    headers: { 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.data.code, 'BAD_ORIGIN');

  const sameOrigin = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body,
    headers: { Origin: baseUrl, 'Sec-Fetch-Site': 'same-origin' },
  });
  assert.equal(sameOrigin.status, 401);
  assert.equal(sameOrigin.data.code, 'UNAUTHENTICATED');
});

/* Plans ------------------------------------------------------------- */

test('returns default plans and adapts day counts from 2027 to 2100', async (t) => {
  const { baseUrl } = await startServer(t);
  const { cookie } = await register(baseUrl, { name: 'Yugandhar P' });

  const cases = [
    [2027, 1, 31, 'January 2027'],
    [2027, 2, 28, 'February 2027'],
    [2027, 4, 30, 'April 2027'],
    [2028, 2, 29, 'February 2028'],
    [2029, 2, 28, 'February 2029'],
    [2096, 2, 29, 'February 2096'],
    [2100, 2, 28, 'February 2100'],
    [2100, 12, 31, 'December 2100'],
  ];

  for (const [year, month, days, label] of cases) {
    const result = await request(baseUrl, `/api/plans/${year}/${month}`, { cookie });
    assert.equal(result.status, 200, `${label} should load`);
    const plan = result.data;
    assert.equal(plan.year, year);
    assert.equal(plan.month, month);
    assert.equal(plan.days, days, `${label} day count`);
    assert.equal(plan.label, label);
    assert.equal(plan.name, 'Yugandhar P');
    assert.equal(plan.focus, '');
    assert.equal(plan.notes, '');
    assert.equal(plan.habits.length, 10);
    for (const habit of plan.habits) {
      assert.equal(habit.name, '');
      assert.equal(habit.done.length, days);
      assert.ok(habit.done.every((value) => value === false));
    }
    assert.equal(plan.sleep.length, days);
    assert.ok(plan.sleep.every((value) => value === null));
    assert.equal(plan.goals.length, 4);
    assert.ok(plan.goals.every((goal) => goal.text === '' && goal.done === false));
    assert.equal(plan.updatedAt, null);
  }

  for (const badPath of [
    '/api/plans/2026/12',
    '/api/plans/2101/1',
    '/api/plans/2027/0',
    '/api/plans/2027/13',
    '/api/plans/2027/abc',
    '/api/plans/2027/01x',
    '/api/plans/02027/1',
    '/api/plans/-2027/1',
  ]) {
    const result = await request(baseUrl, badPath, { cookie });
    assert.equal(result.status, 400, `${badPath} should be rejected`);
    assert.equal(result.data.code, 'INVALID_MONTH');
  }

  const wrongShape = await request(baseUrl, '/api/plans/2027/1/extra', { cookie });
  assert.equal(wrongShape.status, 404);
  assert.equal(wrongShape.data.code, 'NOT_FOUND');
});

test('saves, trims, reloads and isolates plans per month and year', async (t) => {
  const { baseUrl } = await startServer(t);
  const { cookie } = await register(baseUrl);

  const payload = planPayload(31);
  payload.name = '  Yugandhar P  ';
  payload.focus = '  CONSISTENCY  ';
  payload.habits[0].name = '  Drink 2L water  ';
  payload.goals[0].text = '  Read 4 books  ';
  payload.notes = '  keep the spaces around notes  ';

  const saved = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    cookie,
    body: payload,
  });
  assert.equal(saved.status, 200, saved.text);
  const plan = saved.data;
  assert.equal(plan.year, 2027);
  assert.equal(plan.month, 1);
  assert.equal(plan.days, 31);
  assert.equal(plan.name, 'Yugandhar P');
  assert.equal(plan.focus, 'CONSISTENCY');
  assert.equal(plan.habits.length, 10);
  assert.equal(plan.habits[0].name, 'Drink 2L water');
  assert.equal(plan.habits[0].done.length, 31);
  assert.equal(plan.habits[0].done[0], true);
  assert.equal(plan.habits[0].done[4], false);
  assert.equal(plan.habits[1].done[3], true);
  assert.equal(plan.habits[2].name, '');
  assert.equal(plan.habits[2].done.length, 31);
  assert.equal(plan.sleep.length, 31);
  assert.deepEqual(plan.sleep.slice(0, 5), [8, 8, 6, null, null]);
  assert.equal(plan.goals.length, 4);
  assert.ok(plan.goals[0].text === 'Read 4 books' && plan.goals[0].done === true);
  assert.ok(plan.goals[1].text === 'Move every day' && plan.goals[1].done === false);
  assert.equal(plan.goals[2].text, '');
  assert.equal(plan.notes, '  keep the spaces around notes  ');
  assert.ok(plan.updatedAt);
  assert.ok(!Number.isNaN(Date.parse(plan.updatedAt)));

  const reloaded = await request(baseUrl, '/api/plans/2027/1', { cookie });
  assert.equal(reloaded.status, 200);
  assert.deepEqual(reloaded.data, plan);

  // A neighboring month and the same month next year start empty.
  const nextMonth = await request(baseUrl, '/api/plans/2027/2', { cookie });
  assert.equal(nextMonth.data.updatedAt, null);
  assert.equal(nextMonth.data.habits[0].name, '');

  const nextYear = await request(baseUrl, '/api/plans/2028/1', { cookie });
  assert.equal(nextYear.data.updatedAt, null);
  assert.equal(nextYear.data.habits[0].name, '');
  assert.equal(nextYear.data.sleep[0], null);
  assert.equal(nextYear.data.notes, '');

  // February 2028 has 29 days and stores all of them.
  const febPayload = planPayload(29, {
    name: 'Leap plan',
    sleep: Array.from({ length: 29 }, (_, i) => (i === 28 ? 9 : 7)),
  });
  const savedFeb = await request(baseUrl, '/api/plans/2028/2', {
    method: 'PUT',
    cookie,
    body: febPayload,
  });
  assert.equal(savedFeb.status, 200, savedFeb.text);
  assert.equal(savedFeb.data.days, 29);
  assert.equal(savedFeb.data.habits[0].done.length, 29);
  assert.equal(savedFeb.data.sleep.length, 29);
  assert.equal(savedFeb.data.sleep[28], 9);

  // February 2029 has 28 days; 28-item arrays round-trip.
  const feb2029 = planPayload(28, { name: 'Short February' });
  const savedShort = await request(baseUrl, '/api/plans/2029/2', {
    method: 'PUT',
    cookie,
    body: feb2029,
  });
  assert.equal(savedShort.status, 200, savedShort.text);
  assert.equal(savedShort.data.days, 28);
  assert.equal(savedShort.data.habits[0].done.length, 28);
  assert.equal(savedShort.data.sleep.length, 28);

  // Extra goals up to 8 are kept.
  const withExtraGoals = planPayload(31, {
    goals: Array.from({ length: 8 }, (_, i) => ({ text: `Goal ${i + 1}`, done: i === 0 })),
  });
  const savedGoals = await request(baseUrl, '/api/plans/2027/3', {
    method: 'PUT',
    cookie,
    body: withExtraGoals,
  });
  assert.equal(savedGoals.status, 200, savedGoals.text);
  assert.equal(savedGoals.data.goals.length, 8);
  assert.equal(savedGoals.data.goals[7].text, 'Goal 8');

  // The original January plan is untouched.
  const janAgain = await request(baseUrl, '/api/plans/2027/1', { cookie });
  assert.equal(janAgain.data.name, 'Yugandhar P');
  assert.equal(janAgain.data.notes, '  keep the spaces around notes  ');
});

test('rejects invalid plan payloads without overwriting saved data', async (t) => {
  const { baseUrl } = await startServer(t);
  const { cookie } = await register(baseUrl);

  const original = planPayload(31, { name: 'Original plan' });
  const saved = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    cookie,
    body: original,
  });
  assert.equal(saved.status, 200);

  const cases = [
    ['array body', [], (data) => data.fields !== undefined || data.code === 'INVALID_PLAN'],
    ['bad sleep value', planPayload(31, { sleep: Array(31).fill(4) }), (d) => d.fields.sleep],
    ['fractional sleep', planPayload(31, { sleep: Array(31).fill(7.5) }), (d) => d.fields.sleep],
    ['too many habits', planPayload(31, { habits: Array(11).fill({ name: 'x', done: [] }) }), (d) => d.fields.habits],
    ['bad habit', planPayload(31, { habits: [{ name: 5, done: ['yes'] }] }), (d) => d.fields['habits.0.done']],
    ['too many goals', planPayload(31, { goals: Array(9).fill({ text: 'x', done: false }) }), (d) => d.fields.goals],
    ['bad goal', planPayload(31, { goals: [{ text: 'ok', done: 'yes' }] }), (d) => d.fields['goals.0.done']],
    ['notes too long', planPayload(31, { notes: 'n'.repeat(5001) }), (d) => d.fields.notes],
    ['name too long', planPayload(31, { name: 'n'.repeat(81) }), (d) => d.fields.name],
    ['focus too long', planPayload(31, { focus: 'f'.repeat(61) }), (d) => d.fields.focus],
    ['habit name too long', planPayload(31, { habits: [{ name: 'h'.repeat(81), done: [] }] }), (d) => d.fields['habits.0.name']],
    ['goal text too long', planPayload(31, { goals: [{ text: 'g'.repeat(161), done: false }] }), (d) => d.fields['goals.0.text']],
    ['sleep too long for month', planPayload(29, { sleep: Array(29).fill(7) }), (d) => d.fields.sleep],
    ['missing collections', { name: 'Only a name' }, (d) => d.fields.habits && d.fields.sleep && d.fields.goals],
  ];

  for (const [label, body, check] of cases) {
    // Use February 2027 (28 days) for the 29-entry sleep case.
    const url = label === 'sleep too long for month' ? '/api/plans/2027/2' : '/api/plans/2027/1';
    const result = await request(baseUrl, url, { method: 'PUT', cookie, body });
    assert.equal(result.status, 422, `${label}: expected 422, got ${result.status} ${result.text}`);
    assert.equal(result.data.code, 'INVALID_PLAN', label);
    assert.ok(check(result.data), `${label}: expected field details in ${result.text}`);
  }

  const after = await request(baseUrl, '/api/plans/2027/1', { cookie });
  assert.equal(after.data.name, 'Original plan');

  const wrongType = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    cookie,
    body: '<plan/>',
    raw: true,
    headers: { 'Content-Type': 'application/xml' },
  });
  assert.equal(wrongType.status, 415);

  const badOrigin = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    cookie,
    body: original,
    headers: { Origin: 'http://attacker.example' },
  });
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.data.code, 'BAD_ORIGIN');

  const badMethod = await request(baseUrl, '/api/plans/2027/1', { method: 'DELETE', cookie });
  assert.equal(badMethod.status, 405);
  assert.match(badMethod.headers.get('allow'), /GET, PUT/);
});

test('plans are private to each account', async (t) => {
  const { baseUrl } = await startServer(t);

  const alice = await register(baseUrl, { name: 'Alice Adams', email: 'alice@example.com' });
  const bob = await register(baseUrl, { name: 'Bob Brown', email: 'bob@example.com' });

  const aliceSaved = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    cookie: alice.cookie,
    body: planPayload(31, { name: 'Alice plan', notes: 'Alice private notes' }),
  });
  assert.equal(aliceSaved.status, 200);

  const bobBefore = await request(baseUrl, '/api/plans/2027/1', { cookie: bob.cookie });
  assert.equal(bobBefore.status, 200);
  assert.equal(bobBefore.data.name, 'Bob Brown');
  assert.equal(bobBefore.data.notes, '');
  assert.equal(bobBefore.data.updatedAt, null);
  assert.equal(bobBefore.data.habits[0].name, '');
  assert.equal(bobBefore.data.sleep[0], null);

  const bobSaved = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    cookie: bob.cookie,
    body: planPayload(31, { name: 'Bob plan', notes: 'Bob private notes' }),
  });
  assert.equal(bobSaved.status, 200);

  const aliceAfter = await request(baseUrl, '/api/plans/2027/1', { cookie: alice.cookie });
  assert.equal(aliceAfter.data.name, 'Alice plan');
  assert.equal(aliceAfter.data.notes, 'Alice private notes');

  const bobAfter = await request(baseUrl, '/api/plans/2027/1', { cookie: bob.cookie });
  assert.equal(bobAfter.data.name, 'Bob plan');
  assert.equal(bobAfter.data.notes, 'Bob private notes');

  const unauth = await request(baseUrl, '/api/plans/2027/1', {
    method: 'PUT',
    body: planPayload(31),
  });
  assert.equal(unauth.status, 401);
});
