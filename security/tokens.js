import crypto from 'node:crypto';

export { sign } from '../materials/token-base.js';

export const ALLOWED_ALG = 'HS256';
export const ISSUER = 'piletikassa';

const nowSeconds = () => Math.floor(Date.now() / 1000);
const random = () => crypto.randomBytes(32).toString('base64url');

function decode(part) {
  const value = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('kuju');
  return value;
}

function sameBytes(a, b) {
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyToken(token, secret, { now = nowSeconds(), issuer = ISSUER } = {}) {
  const parts = String(token).split('.');
  if (parts.length !== 3) return { ok: false, err: 'format' };
  let header;
  let content;
  try {
    header = decode(parts[0]);
    content = decode(parts[1]);
  } catch {
    return { ok: false, err: 'format' };
  }
  if (header.alg !== ALLOWED_ALG) return { ok: false, err: 'algorithm' };
  const expected = crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest();
  if (!sameBytes(Buffer.from(parts[2], 'base64url'), expected)) return { ok: false, err: 'signature' };
  if (content.iss !== issuer) return { ok: false, err: 'issuer' };
  if (typeof content.exp !== 'number' || now >= content.exp) return { ok: false, err: 'expired' };
  return { ok: true, content };
}

export function makeRevocationList({ now = nowSeconds } = {}) {
  const revoked = new Map();
  return {
    revoke({ jti, exp }) {
      revoked.set(jti, exp);
    },
    isRevoked(jti) {
      return revoked.has(jti);
    },
    cleanup() {
      let removed = 0;
      for (const [jti, exp] of revoked) {
        if (exp < now()) {
          revoked.delete(jti);
          removed += 1;
        }
      }
      return removed;
    },
    size: () => revoked.size,
  };
}

export function makeRefreshChain() {
  const tokens = new Map();
  const deadChains = new Set();
  const issue = (chainId = random()) => {
    const token = random();
    tokens.set(token, { chainId, used: false });
    return { token, chainId };
  };
  return {
    issue,
    use(token) {
      const entry = tokens.get(token);
      if (!entry) return { ok: false, reason: 'unknown' };
      if (deadChains.has(entry.chainId)) return { ok: false, reason: 'ahel tühistatud' };
      if (entry.used) {
        deadChains.add(entry.chainId);
        return { ok: false, reason: 'märki kasutati teist korda: VARGUS, ahel tühistatud' };
      }
      entry.used = true;
      const next = issue(entry.chainId);
      return { ok: true, token: next.token, chainId: entry.chainId };
    },
  };
}

export const FLOW = [
  'suuna kasutaja pakkuja juurde: response_type=code, scope=openid email, state ja PKCE challenge',
  'kasutaja logib sisse pakkuja lehel: parool ei puutu meie serverit',
  'pakkuja suunab tagasi meie callback-aadressile koodi ja state-iga',
  'kontrolli, et tagasi tulnud state on sama, mis enne suunamist salvestatud',
  'vaheta kood serveris märkide vastu: kood, PKCE verifier ja kliendi saladus',
  'kontrolli ID-märki: allkiri pakkuja võtmega, iss, aud, exp ja nonce',
  'leia kasutaja sub järgi ja loo MEIE oma sessioon; pakkuja märke ei hoita',
];

export function makeState() {
  return random();
}

export function makePkce() {
  const verifier = random();
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge, method: 'S256' };
}

export function checkPkce(verifier, challenge) {
  const computed = crypto.createHash('sha256').update(String(verifier)).digest();
  return sameBytes(computed, Buffer.from(String(challenge), 'base64url'));
}
