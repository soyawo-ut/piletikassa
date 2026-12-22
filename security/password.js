import crypto from 'node:crypto';
import { check, signIn as signInBase } from '../materials/password-base.js';

export { check };

export const DEFAULTS = { N: 2 ** 16, r: 8, p: 1, keyLength: 32, saltLength: 16 };

export const SAME_ERROR = 'Vale e-post või parool';

export const MIN_LENGTH = 15;
export const MAX_LENGTH = 128;

const MAXMEM = 512 * 1024 * 1024;

export function hash(password, { N, r, p, keyLength = 32, saltLength = 16 } = DEFAULTS) {
  const salt = crypto.randomBytes(saltLength);
  return new Promise((resolve, reject) => {
    crypto.scrypt(String(password).normalize('NFC'), salt, keyLength, { N, r, p, maxmem: MAXMEM },
      (err, key) => {
        if (err) return reject(err);
        resolve(`scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${key.toString('base64')}`);
      });
  });
}

export const FAKE_HASH = `scrypt$${DEFAULTS.N}$${DEFAULTS.r}$${DEFAULTS.p}$`
  + `${crypto.randomBytes(DEFAULTS.saltLength).toString('base64')}$`
  + `${crypto.randomBytes(DEFAULTS.keyLength).toString('base64')}`;

async function timeOne(cost) {
  const t0 = performance.now();
  await hash('kalibreerimise-parool', { ...DEFAULTS, N: 2 ** cost });
  return performance.now() - t0;
}

export async function calibrate(targetMs, { from = 12, to = 17, rounds = 3 } = {}) {
  await timeOne(from);
  const attempts = [];
  for (let cost = from; cost <= to; cost += 1) {
    const times = [];
    for (let i = 0; i < rounds; i += 1) times.push(await timeOne(cost));
    times.sort((a, b) => a - b);
    attempts.push({ cost, ms: Math.round(times[Math.floor(rounds / 2)]) });
  }
  const fitting = attempts.filter((a) => a.ms <= targetMs);
  const best = fitting.at(-1) ?? attempts[0];
  return { attempts, cost: best.cost, ms: best.ms, targetMs };
}

export async function signIn(credentials, { findUser, saveHash }) {
  let found = null;
  const result = await signInBase(credentials, {
    findUser: async (email) => {
      found = await findUser(email);
      return found;
    },
    fakeHash: FAKE_HASH,
    sameError: SAME_ERROR,
  });
  if (result.ok && saveHash && needsRehash(found.passwordHash)) {
    await saveHash(found.id, await hash(String(credentials.password)));
  }
  return result;
}

export async function signInNaive({ email, password }, { findUser }) {
  const user = await findUser(String(email).trim().toLowerCase());
  if (!user) return { ok: false, err: SAME_ERROR };
  if (!(await check(String(password), user.passwordHash))) return { ok: false, err: SAME_ERROR };
  return { ok: true, userId: user.id, role: user.role };
}

export function checkPassword(password, { denied = [] } = {}) {
  const text = String(password).normalize('NFC');
  const length = [...text].length;
  const errors = [];
  if (length < MIN_LENGTH) errors.push(`liiga lühike: vähemalt ${MIN_LENGTH} märki`);
  if (length > MAX_LENGTH) errors.push(`liiga pikk: kuni ${MAX_LENGTH} märki`);
  const lower = text.toLowerCase();
  if (denied.some((d) => String(d).normalize('NFC').toLowerCase() === lower)) {
    errors.push('see parool on lekkinud paroolide nimekirjas');
  }
  return { ok: errors.length === 0, errors };
}

export function needsRehash(stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return true;
  const [, N, r, p] = parts.map(Number);
  return N < DEFAULTS.N || r < DEFAULTS.r || p < DEFAULTS.p;
}
