import { promisify } from 'node:util';
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';

const scrypt = promisify(scryptCallback);

const SCRYPT_PARAMS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEY_LENGTH = 64;

export const NAME_MAX = 60;
export const EMAIL_MAX = 254;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

/** Hash a password with a fresh random salt. Format: scrypt$N$r$p$salt$hash */
export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, KEY_LENGTH, SCRYPT_PARAMS);
  return [
    'scrypt',
    SCRYPT_PARAMS.N,
    SCRYPT_PARAMS.r,
    SCRYPT_PARAMS.p,
    salt.toString('hex'),
    Buffer.from(derived).toString('hex'),
  ].join('$');
}

export async function verifyPassword(password, storedHash) {
  try {
    const parts = String(storedHash).split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltHex, hashHex] = parts;
    const salt = Buffer.from(saltHex, 'hex');
    const expected = Buffer.from(hashHex, 'hex');
    if (salt.length === 0 || expected.length === 0) return false;

    const derived = await scrypt(password, salt, expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: SCRYPT_PARAMS.maxmem,
    });
    const actual = Buffer.from(derived);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function newSessionToken() {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function normalizeName(name) {
  return String(name).trim().replace(/\s+/g, ' ');
}

export function validateName(name) {
  if (typeof name !== 'string') return { ok: false, error: 'Please enter your full name.' };
  const value = normalizeName(name);
  if (value.length < 1) return { ok: false, error: 'Please enter your full name.' };
  if (value.length > NAME_MAX) {
    return { ok: false, error: `Name must be ${NAME_MAX} characters or fewer.` };
  }
  return { ok: true, value };
}

export function normalizeEmail(email) {
  return String(email).trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email) {
  if (typeof email !== 'string') return { ok: false, error: 'Please enter a valid email address.' };
  const value = normalizeEmail(email);
  if (value.length === 0) return { ok: false, error: 'Please enter your email address.' };
  if (value.length > EMAIL_MAX) return { ok: false, error: 'That email address is too long.' };
  if (!EMAIL_RE.test(value)) return { ok: false, error: 'Enter a valid email address, like you@example.com.' };
  return { ok: true, value };
}

export function validatePassword(password) {
  if (typeof password !== 'string') return { ok: false, error: 'Please enter a password.' };
  if (password.length < PASSWORD_MIN) {
    return { ok: false, error: `Password must be at least ${PASSWORD_MIN} characters.` };
  }
  if (password.length > PASSWORD_MAX) {
    return { ok: false, error: `Password must be ${PASSWORD_MAX} characters or fewer.` };
  }
  return { ok: true, value: password };
}

export function toPublicUser(row) {
  return {
    id: Number(row.id),
    name: row.name,
    email: row.email,
    createdAt: row.created_at || row.createdAt || null,
  };
}

export function firstNameOf(name) {
  return normalizeName(name).split(' ')[0] || '';
}
