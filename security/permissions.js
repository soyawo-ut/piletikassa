import { COOKIE_NAME } from './session.js';

export const ROLES = {
  guest: [],
  user: ['event:view', 'order:create', 'order:view_own'],
  organizer: ['event:view', 'event:create', 'event:update_own', 'event:delete_own', 'order:view_own'],
  admin: [
    'event:view', 'event:create', 'event:update_all', 'event:delete_all',
    'order:view_all', 'user:manage',
  ],
};

export const PUBLIC = [
  { method: 'GET', path: '/api/health' },
  { method: 'GET', path: '/api/events' },
  { method: 'GET', path: '/api/events/:id' },
  { method: 'POST', path: '/api/login' },
  { method: 'POST', path: '/api/register' },
];

export const UI_ROLE = {
  purpose: 'kasutajakogemus: ära näita nuppu, mida kasutaja nagunii kasutada ei saa',
  not_purpose: 'turve: server kontrollib iga päringut ise, peidetud nupp ei keela midagi',
  checkResult: 'otsus tehakse serveris; liides näitab ainult serveri vastust',
};

export function readCookie(line, name) {
  if (!line) return null;
  for (const part of String(line).split(';')) {
    const at = part.indexOf('=');
    if (at === -1) continue;
    if (part.slice(0, at).trim() === name) return decodeURIComponent(part.slice(at + 1).trim());
  }
  return null;
}

export function makeAuth({ readSession, cookieName = COOKIE_NAME }) {
  return async (req, res, next) => {
    const id = readCookie(req.headers?.cookie, cookieName);
    const session = id ? await readSession(id) : null;
    req.user = session ? { id: session.userId, role: session.role } : null;
    next();
  };
}

export function permissionsOf(role) {
  return ROLES[role] ?? ROLES.guest;
}

export function may(user, permission) {
  return Boolean(user) && permissionsOf(user.role).includes(permission);
}

export function requireSignIn(req) {
  if (!req.user) return { ok: false, code: 401, err: 'logi sisse' };
  return { ok: true };
}

export function requirePermission(req, permission) {
  if (!req.user) return { ok: false, code: 401, err: 'logi sisse' };
  if (!may(req.user, permission)) return { ok: false, code: 403, err: 'sul ei ole selleks õigust' };
  return { ok: true };
}

export function mayWithObject(user, action, object) {
  if (!user) return { ok: false, code: 401, err: 'logi sisse' };
  const all = may(user, `${action}_all`);
  const own = may(user, `${action}_own`);
  if (!all && !own) return { ok: false, code: 403, err: 'sul ei ole selleks õigust' };
  if (!object) return { ok: false, code: 404, err: 'ei leitud' };
  if (all) return { ok: true, base: 'all' };
  if (object.ownerId === user.id) return { ok: true, base: 'owner' };
  return { ok: false, code: 404, err: 'ei leitud' };
}

function matches(pattern, path) {
  const want = pattern.split('/');
  const got = String(path).split('?')[0].split('/');
  if (want.length !== got.length) return false;
  return want.every((segment, i) => (segment.startsWith(':') ? got[i] !== '' : segment === got[i]));
}

export function isPublic(method, path) {
  return PUBLIC.some((route) => route.method === method && matches(route.path, path));
}

export function protectedByDefault(req) {
  if (isPublic(req.method, req.path)) return { ok: true, public: true };
  return requireSignIn(req);
}
