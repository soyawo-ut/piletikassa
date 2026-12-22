import crypto from 'node:crypto';

export const COOKIE_NAME = '__Host-session';

export const LIFETIME = { absolute: 12 * 60 * 60_000, idle: 30 * 60_000 };

export const SAMESITE = {
  Strict: 'küpsis läheb kaasa ainult sama saidi päringutega, ka mitte võõralt saidilt tulnud lingiklõpsuga',
  Lax: 'küpsis läheb kaasa sama saidi päringutega ja võõralt saidilt tulnud GET-navigeerimisega, mitte vormi POST-iga',
  None: 'küpsis läheb kaasa ka võõra saidi päringutega; brauser NÕUAB siis Secure atribuuti',
};

export function makeId() {
  return crypto.randomBytes(32).toString('base64url');
}

export function isValid(session, { now = Date.now(), lastSeen = now } = {}) {
  if (now > session.expires) return { valid: false, reason: 'absolute' };
  if (now - lastSeen > LIFETIME.idle) return { valid: false, reason: 'idle' };
  return { valid: true };
}

export function makeMemoryStore({ now = Date.now } = {}) {
  const sessions = new Map();
  return {
    async make(userId, { lifetimeMs = LIFETIME.absolute, ...extra } = {}) {
      const id = makeId();
      const at = now();
      sessions.set(id, { ...extra, userId, created: at, lastSeen: at, expires: at + lifetimeMs });
      return id;
    },
    async read(id) {
      const session = sessions.get(id);
      if (!session) return null;
      const at = now();
      if (!isValid(session, { now: at, lastSeen: session.lastSeen }).valid) {
        sessions.delete(id);
        return null;
      }
      session.lastSeen = at;
      return { id, ...session };
    },
    async remove(id) {
      return sessions.delete(id);
    },
    async deleteUser(userId) {
      let removed = 0;
      for (const [id, session] of sessions) {
        if (session.userId === userId) {
          sessions.delete(id);
          removed += 1;
        }
      }
      return removed;
    },
    size: () => sessions.size,
  };
}

export function cookieOptions({ lifetimeMs = LIFETIME.absolute } = {}) {
  return {
    path: '/',
    maxAge: Math.floor(lifetimeMs / 1000),
    sameSite: 'Lax',
    httpOnly: true,
    secure: true,
  };
}

export function cookieLine(value, options = cookieOptions()) {
  const parts = [`${COOKIE_NAME}=${value}`, `Path=${options.path}`, `Max-Age=${options.maxAge}`,
    `SameSite=${options.sameSite}`];
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.secure) parts.push('Secure');
  return parts.join('; ');
}

export function clearLine() {
  return cookieLine('', { ...cookieOptions(), maxAge: 0 });
}

function siteOf(url) {
  const { protocol, hostname } = new URL(url);
  const isIp = /^[\d.]+$/.test(hostname) || hostname.includes(':');
  const labels = hostname.split('.');
  const site = isIp || labels.length <= 2 ? hostname : labels.slice(-2).join('.');
  return `${protocol}//${site}`;
}

export function sameSiteFor(a, b) {
  return siteOf(a) === siteOf(b);
}

export async function bindSignIn(store, oldId, userId, { lifetimeMs = LIFETIME.absolute } = {}) {
  if (oldId) await store.remove(oldId);
  return store.make(userId, { lifetimeMs });
}
