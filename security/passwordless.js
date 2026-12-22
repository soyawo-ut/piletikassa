import crypto from 'node:crypto';

export const LIFETIME_MS = 15 * 60 * 1000;

export const SEND_RESPONSE = 'Kui aadress on meil olemas, saatsime sinna sisselogimise lingi.';

const random = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (data) => crypto.createHash('sha256').update(data).digest();

export function hashToken(token) {
  return sha256(String(token)).toString('base64url');
}

export function makeToken() {
  const token = random();
  return { token, hash: hashToken(token) };
}

export function makeStore({ now = Date.now, lifetimeMs = LIFETIME_MS } = {}) {
  const rows = new Map();
  return {
    save(hash, email, extra = {}) {
      rows.set(hash, { ...extra, email, expires: now() + lifetimeMs, used: false, revoked: false });
    },
    revokeOld(email) {
      let revoked = 0;
      for (const row of rows.values()) {
        if (row.email === email && !row.used && !row.revoked && now() <= row.expires) {
          row.revoked = true;
          revoked += 1;
        }
      }
      return revoked;
    },
    redeem(token) {
      const row = rows.get(hashToken(token));
      if (!row) return { ok: false, reason: 'unknown' };
      if (row.used) return { ok: false, reason: 'already used' };
      if (row.revoked) return { ok: false, reason: 'replaced by a newer link' };
      if (now() > row.expires) return { ok: false, reason: 'expired' };
      row.used = true;
      return { ok: true, email: row.email };
    },
    size: () => rows.size,
  };
}

export function makeChallenge() {
  return random();
}

export function rpIdHash(rpId) {
  return sha256(rpId);
}

function parseAuthData(authData) {
  const data = Buffer.from(authData);
  return {
    rpIdHash: data.subarray(0, 32),
    userPresent: (data[32] & 0x01) !== 0,
    userVerified: (data[32] & 0x04) !== 0,
    counter: data.readUInt32BE(33),
  };
}

function checkCommon(response, { type, expectedChallenge, expectedOrigin, rpId }) {
  let client;
  try {
    client = JSON.parse(Buffer.from(response.clientDataJSON).toString('utf8'));
  } catch {
    return { err: 'clientData ei ole loetav' };
  }
  if (client.type !== type) return { err: 'tüüp ei klapi' };
  if (client.challenge !== expectedChallenge) return { err: 'väljakutse ei klapi' };
  if (client.origin !== expectedOrigin) return { err: 'lähtekoht' };
  const auth = parseAuthData(response.authData);
  if (!auth.rpIdHash.equals(rpIdHash(rpId))) return { err: 'rpId ei klapi' };
  if (!auth.userPresent) return { err: 'kasutaja ei olnud kohal' };
  return { auth };
}

export function verifyRegistration(response, { expectedChallenge, expectedOrigin, rpId }) {
  const { err, auth } = checkCommon(response,
    { type: 'webauthn.create', expectedChallenge, expectedOrigin, rpId });
  if (err) return { ok: false, err };
  return {
    ok: true,
    publicKey: response.publicKey,
    counter: auth.counter,
    userVerified: auth.userVerified,
  };
}

export function verifySignIn(response, {
  publicKey, expectedChallenge, expectedOrigin, rpId, storedCounter = 0,
}) {
  const { err, auth } = checkCommon(response,
    { type: 'webauthn.get', expectedChallenge, expectedOrigin, rpId });
  if (err) return { ok: false, err };
  const message = Buffer.concat([Buffer.from(response.authData),
    sha256(Buffer.from(response.clientDataJSON))]);
  let valid = false;
  try {
    valid = crypto.verify('sha256', message, publicKey, Buffer.from(response.signature));
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, err: 'allkiri ei klapi' };
  if ((auth.counter !== 0 || storedCounter !== 0) && auth.counter <= storedCounter) {
    return { ok: false, err: 'loendur ei kasvanud — võimalik kloon' };
  }
  return { ok: true, counter: auth.counter, userVerified: auth.userVerified };
}

export function adviseMethod({ role, devicesPerUser = 1, emailDependencyOk = true }) {
  if (role === 'organizer' || role === 'admin') return 'passkey';
  if (devicesPerUser > 1 || !emailDependencyOk) return 'passkey';
  return 'magic_link';
}
