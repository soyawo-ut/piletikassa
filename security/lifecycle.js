import crypto from 'node:crypto';
import { checkPassword as checkStrength } from './password.js';
import { makeToken } from './passwordless.js';

export const RESET_LIFETIME_MS = 10 * 60 * 1000;

export const RESET_RESPONSE = 'Kui konto selle aadressiga on olemas, saatsime sinna parooli taastamise lingi.';

export const STATE_PATH = 'GET /api/me';

export const TOTP_STEP_S = 30;
export const TOTP_DIGITS = 6;
export const TOTP_WINDOW = 1;

export async function changePassword({ userId, oldPassword, newPassword }, {
  findUser, checkPassword, hash, storeHash, clearUserSessions, make,
}) {
  const user = await findUser(userId);
  if (!user) return { ok: false, code: 404, err: 'kasutajat ei ole' };
  if (!(await checkPassword(String(oldPassword ?? ''), user.passwordHash))) {
    return { ok: false, code: 403, err: 'vana parool ei klapi' };
  }
  const strength = checkStrength(newPassword);
  if (!strength.ok) return { ok: false, code: 400, err: strength.errors.join('; ') };
  await storeHash(userId, await hash(newPassword));
  await clearUserSessions(userId);
  const newSessionId = await make(userId);
  return { ok: true, newSessionId };
}

export function makeReset({ now = Date.now, makeStore }) {
  const store = makeStore({ now, lifetimeMs: RESET_LIFETIME_MS });
  return {
    ask(userId) {
      const { token, hash } = makeToken();
      store.save(hash, userId);
      return token;
    },
    redeem(token) {
      const result = store.redeem(token);
      return result.ok ? { ok: true, userId: result.email } : result;
    },
    revokeOld(userId) {
      return store.revokeOld(userId);
    },
  };
}

export function totp(secret, { at = Date.now(), step = TOTP_STEP_S, digits = TOTP_DIGITS } = {}) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / step)));
  const mac = crypto.createHmac('sha1', secret).update(counter).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const number = (mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(number).padStart(digits, '0');
}

export function checkTotp(secret, code, { at = Date.now(), window = TOTP_WINDOW } = {}) {
  const given = Buffer.from(String(code));
  for (let shift = -window; shift <= window; shift += 1) {
    const expected = Buffer.from(totp(secret, { at: at + shift * TOTP_STEP_S * 1000 }));
    if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) {
      return { ok: true, shift };
    }
  }
  return { ok: false };
}

export function makeTotpGuard({ now = Date.now } = {}) {
  const used = new Map();
  const keepMs = (2 * TOTP_WINDOW + 1) * TOTP_STEP_S * 1000;
  const key = (userId, code) => `${userId}:${code}`;
  return {
    isUsed(userId, code) {
      const until = used.get(key(userId, code));
      if (until === undefined) return false;
      if (until < now()) {
        used.delete(key(userId, code));
        return false;
      }
      return true;
    },
    markUsed(userId, code) {
      used.set(key(userId, code), now() + keepMs);
    },
  };
}

export function isSafePath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return false;
  if (path.startsWith('//') || path.includes('\\')) return false;
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  try {
    return new URL(path, 'https://piletikassa.invalid').origin === 'https://piletikassa.invalid';
  } catch {
    return false;
  }
}

export function redirectTarget({ signedIn, triedFrom }) {
  const target = isSafePath(triedFrom) ? triedFrom : '/';
  return signedIn ? target : `/login?next=${encodeURIComponent(target)}`;
}

export function deletionPlan({ hasOrders }) {
  const steps = ['kustuta kõik sessioonid ja värskendusmärgid: sisselogimine lõpeb kohe igas seadmes'];
  if (hasOrders) {
    steps.push('anonümiseeri ostud: summa, kuupäev ja sündmus jäävad, nimi ja e-post eemaldatakse');
  }
  steps.push('kustuta isikuandmed: nimi, e-post, parooliräsi, passkey võtmed ja TOTP saladus');
  steps.push('kustuta pooleli taastamis- ja sisselogimislingid');
  steps.push(hasOrders
    ? 'jäta alles ainult isikuta konto-id, millele ostud viitavad'
    : 'kustuta kasutaja rida tervikuna');
  return { canFullyDelete: !hasOrders, steps };
}
