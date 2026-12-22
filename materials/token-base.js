// C11 Ex3 — ETTE ANTUD märgi allkirjastaja. Seda faili sa ei kirjuta.
//
// ★ MIKS SEE SINULE ANTAKSE. Loeng 11 (näide 06_jwt) ehitas märgi juba läbi:
//   base64url päis ja sisu, HMAC-SHA256 allkiri. Sinu töö on järgmine kiht —
//   KONTROLL (algoritm meie koodist, väljastaja, aegumine), tühistamine ja
//   värskendusahel.
//
// ★ check-tokens.js loeb KÕIKE sinu security/tokens.js-ist: ekspordi sealt
//   `sign` edasi.

import crypto from 'node:crypto';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

export function sign(content, secret, { lifetimeS = 900, issuer = 'piletikassa' } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = {
    ...content,
    iss: issuer,
    iat: now,
    exp: now + lifetimeS,
    // `jti` teeb tühistamise võimalikuks: nimekiri hoiab tema, mitte märki.
    jti: crypto.randomBytes(12).toString('base64url'),
  };
  const unsigned = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64(body)}`;
  const signature = crypto.createHmac('sha256', secret).update(unsigned).digest('base64url');
  return `${unsigned}.${signature}`;
}
