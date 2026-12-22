// C11 Ex4 — ETTE ANTUD proovijooks.  node check-passwordless.js
//
// ★★ SIIN EI OLE ÜHTKI VÕLTSITUD ALLKIRJA. Võlts-autentija (ette antud) on
//    päris P-256 võtmepaar; server kontrollib teda päris `crypto.verify`-ga.
import { createHash } from 'node:crypto';
import { makeAuthenticator, makeClock, RP_ID, ORIGIN } from './fake-authenticator.js';
import * as P from '../security/passwordless.js';

let ok = 0; const broken = [];
const on = (t, a, b) => { (JSON.stringify(a) === JSON.stringify(b)) ? ok++
  : broken.push(`${t}: sain ${JSON.stringify(a)}, ootasin ${JSON.stringify(b)}`); };

const WATCHDOG_MS = Number(process.env.WATCHDOG_MS ?? 60000);
setTimeout(() => {
  console.log(`   !! JOOKS RIPUB üle ${WATCHDOG_MS / 1000} s.`);
  process.exit(1);
}, WATCHDOG_MS);

// ══ 1. MAAGILINE LINK ═══════════════════════════════════════════════════
const clock = makeClock(1_700_000_000_000);
const store = P.makeStore({ now: clock.now });

const { token, hash } = P.makeToken();
on('★ märk on 256-bitine ja base64url', /^[A-Za-z0-9_-]{43}$/.test(token), true);
on('★★ hoidlasse läheb RÄSI, mitte märk ise', hash === token, false);
on('   ja räsi on märgist tuletatav', P.hashToken(token), hash);

store.save(hash, 'mari@piletikassa.ee');
const l1 = store.redeem(token);
on('★ õige märk lunastub', l1, { ok: true, email: 'mari@piletikassa.ee' });
on('★★ SAMA märk teist korda EI TÖÖTA — e-kiri jääb ajalukku alles',
   store.redeem(token).reason, 'already used');
on('★ tundmatu märk -> tundmatu', store.redeem('midagi-muud').reason, 'unknown');

const { token: m2, hash: r2 } = P.makeToken();
store.save(r2, 'jaan@piletikassa.ee');
clock.next(P.LIFETIME_MS + 1000);
on('★★ AEGUNUD märk ei lunastu', store.redeem(m2).reason, 'expired');
on('★ link aegub 15 minutiga', P.LIFETIME_MS, 15 * 60 * 1000);

// ★ MITU MÄRKI ON ERINEVAD (muidu ei ole nad juhuslikud).
const tokens = new Set(Array.from({ length: 1000 }, () => P.makeToken().token));
on('★ 1000 märki on kõik erinevad', tokens.size, 1000);
on('★ vastus on ALATI sama — muidu on link kasutajate loendaja',
   P.SEND_RESPONSE.startsWith('Kui aadress'), true);

// ══ 2. PASSKEY / WebAuthn ═══════════════════════════════════════════════
const device = makeAuthenticator();
const v1 = P.makeChallenge();
on('★ väljakutse on juhuslik', P.makeChallenge() === P.makeChallenge(), false);

// ── 2a. REGISTREERIMINE ─────────────────────────────────────────────────
const reg = device.register(v1);
const r = P.verifyRegistration(reg,
  { expectedChallenge: v1, expectedOrigin: ORIGIN, rpId: RP_ID });
on('★ korras registreerimine läbib', r.ok, true);
on('★★ ja server saab AVALIKU võtme — privaatvõti ei lahku seadmest',
   String(r.publicKey).includes('BEGIN PUBLIC KEY'), true);
on('   kasutaja oli kohal ja kontrollitud', r.userVerified, true);

on('★★ VALE VÄLJAKUTSE lükatakse tagasi',
   P.verifyRegistration(reg, { expectedChallenge: P.makeChallenge(),
     expectedOrigin: ORIGIN, rpId: RP_ID }).err, 'väljakutse ei klapi');
on('★★★ PÜÜGISAIT (vale lähtekoht) lükatakse tagasi',
   P.verifyRegistration(
     device.register(v1, { wrongOrigin: 'https://piletikassa-ee.com' }),
     { expectedChallenge: v1, expectedOrigin: ORIGIN, rpId: RP_ID }).err, 'lähtekoht');
on('★★★ VALE rpId lükatakse tagasi — võti on domeeniga KRÜPTOGRAAFILISELT seotud',
   P.verifyRegistration(device.register(v1, { wrongRpId: 'kuri.ee' }),
     { expectedChallenge: v1, expectedOrigin: ORIGIN, rpId: RP_ID }).err, 'rpId ei klapi');
on('★ kui kasutaja ei olnud kohal, lükatakse tagasi',
   P.verifyRegistration(device.register(v1, { up: false }),
     { expectedChallenge: v1, expectedOrigin: ORIGIN, rpId: RP_ID }).err,
   'kasutaja ei olnud kohal');

// ── 2b. SISSELOGIMINE ───────────────────────────────────────────────────
const storedKey = r.publicKey;
let storedCounter = r.counter;

const v2 = P.makeChallenge();
const inside = device.signIn(v2);
const s = P.verifySignIn(inside,
  { publicKey: storedKey, expectedChallenge: v2, expectedOrigin: ORIGIN,
    rpId: RP_ID, storedCounter });
on('★★ PÄRIS ALLKIRI kontrollitakse päris avaliku võtmega', s.ok, true);
on('★ ja loendur kasvas', s.counter > storedCounter, true);
storedCounter = s.counter;

const v6 = P.makeChallenge();
on('★★★ RIKUTUD ALLKIRI lükatakse tagasi',
   P.verifySignIn(device.signIn(v6, { breakSignature: true }),
     { publicKey: storedKey, expectedChallenge: v6,
       expectedOrigin: ORIGIN, rpId: RP_ID }).err, 'allkiri ei klapi');

// ★★ KORDUSMÄNG: eile püütud allkiri EI TÖÖTA, sest väljakutse on uus.
const v3 = P.makeChallenge();
const touched = device.signIn(v3);
on('★★★ PÜÜTUD allkiri UUE väljakutsega -> väljakutse ei klapi',
   P.verifySignIn(touched,
     { publicKey: storedKey, expectedChallenge: P.makeChallenge(),
       expectedOrigin: ORIGIN, rpId: RP_ID }).err, 'väljakutse ei klapi');

// ★★ TEISE SEADME võti EI TÖÖTA — see ongi avaliku võtme mõte.
const second = makeAuthenticator();
const v4 = P.makeChallenge();
on('★★★ TEISE SEADME allkiri MEIE võtmega ei klapi',
   P.verifySignIn(second.signIn(v4),
     { publicKey: storedKey, expectedChallenge: v4,
       expectedOrigin: ORIGIN, rpId: RP_ID }).err, 'allkiri ei klapi');

// ★★ KLOONITUD AUTENTIJA: loendur ei kasva.
// ★ Server mäletab VIIMAST nähtud loendurit — minu esimene katse võrdles
//   vahepeal vananenud arvuga ja kontroll ei kukkunud, kuigi defekt oli sees.
storedCounter = device.counterState();
const v5 = P.makeChallenge();
const clone = device.signIn(v5, { dontGrowCounter: true });
on('★★★ loendur ei kasvanud -> võimalik kloon',
   P.verifySignIn(clone,
     { publicKey: storedKey, expectedChallenge: v5, expectedOrigin: ORIGIN,
       rpId: RP_ID, storedCounter }).err, 'loendur ei kasvanud — võimalik kloon');

console.log(`   passkey: allkiri kontrollitud, loendur ${storedCounter}, ` +
            'püügisait / vale rpId / teine seade / kloon — kõik tagasi lükatud');

// ══ 3. VALIK ════════════════════════════════════════════════════════════
// ★ Kolme meetodi kõrvutus on dokumendis. Siin kontrollime OTSUST — ja see on
//   SÕRMEJÄLJENA, mitte kirjas: see fail on sul käes, ja otsus on sinu teha.
//   Vale lahtri korral ütleb kontroll, MIS juhtum.
const fingerprint = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const cellOk = (label, key, value, expected) => {
  if (fingerprint(`${key}:${value}`) === expected) ok++;
  else broken.push(`${label} ${key}: ${JSON.stringify(value)} ei pea paika`);
};
cellOk('★★ meetod', 'organizer',
       P.adviseMethod({ role: 'organizer', devicesPerUser: 1, emailDependencyOk: true }),
       '02c17f67acec');
cellOk('★ meetod', 'userOneDevice',
       P.adviseMethod({ role: 'user', devicesPerUser: 1, emailDependencyOk: true }),
       '5f6c1ab01fc4');

console.log(`${ok} kontrolli OK` + (broken.length ? `, ${broken.length} KATKI` : ''));
broken.forEach((x) => console.log('   !! ' + x));
process.exit(broken.length ? 1 : 0);
