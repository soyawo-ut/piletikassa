// C11 Ex6 — ETTE ANTUD proovijooks.  node check-lifecycle.js
import crypto from 'node:crypto';
import { makeClock } from './fake-authenticator.js';
import * as E from '../security/lifecycle.js';
import * as P from '../security/password.js';
import { makeStore } from '../security/passwordless.js';

let ok = 0; const broken = [];
const on = (t, a, b) => { (JSON.stringify(a) === JSON.stringify(b)) ? ok++
  : broken.push(`${t}: sain ${JSON.stringify(a)}, ootasin ${JSON.stringify(b)}`); };

const WATCHDOG_MS = Number(process.env.WATCHDOG_MS ?? 120000);
setTimeout(() => {
  console.log(`   !! JOOKS RIPUB üle ${WATCHDOG_MS / 1000} s.`);
  process.exit(1);
}, WATCHDOG_MS);

// ── 1. ★★ PAROOLI VAHETUS TAPAB TEISED SESSIOONID ───────────────────────
const OLD = 'vana-parool-2026';
const hash = await P.hash(OLD);
let stored = hash;
let killed = 0;
let created = 0;

const helpers = {
  findUser: async (id) => (id === 'k1' ? { id, passwordHash: stored } : null),
  checkPassword: (p, r) => P.check(p, r),
  hash: (p) => P.hash(p),
  storeHash: async (id, r) => { stored = r; },
  clearUserSessions: async () => { killed += 1; return 3; },
  make: async () => { created += 1; return 'uus-sessioon'; },
};

const wrong = await E.changePassword({ userId: 'k1', oldPassword: 'mitte-see',
                                    newPassword: 'uus-parool-2026', sessionId: 's1' }, helpers);
on('★★ VANA PAROOL küsitakse — kaaperdatud sessioonist ei piisa', wrong.code, 403);
on('   ja midagi ei muutunud', [killed, created], [0, 0]);

const good = await E.changePassword({ userId: 'k1', oldPassword: OLD,
                                   newPassword: 'uus-parool-2026', sessionId: 's1' }, helpers);
on('★ õige vana parooliga vahetus õnnestub', good.ok, true);
on('★★★ ja KÕIK teised sessioonid tapeti', killed, 1);
on('★★ praegune sessioon asendati uuega — kasutaja EI logi ise välja',
   [created, good.newSessionId], [1, 'uus-sessioon']);
on('★ uus parool kehtib', await P.check('uus-parool-2026', stored), true);
on('★ vana enam ei kehti', await P.check(OLD, stored), false);
on('olematu kasutaja -> 404',
   (await E.changePassword({ userId: 'ei-ole' }, helpers)).code, 404);

// ── 2. TAASTAMINE ───────────────────────────────────────────────────────
const clock = makeClock(1_700_000_000_000);
// ★ Taastamine KASUTAB Ex4 hoidlat — sama muster, teine eluiga.
const reset = E.makeReset({ now: clock.now, makeStore });

const t1 = reset.ask('k1');
on('★ märk on pikk ja juhuslik', t1.length >= 43, true);
on('★ lunastamine annab kasutaja', reset.redeem(t1), { ok: true, userId: 'k1' });
on('★★ ja TEIST korda ei anna', reset.redeem(t1).ok, false);

const t2 = reset.ask('k1');
clock.next(E.RESET_LIFETIME_MS + 1000);
on('★★ aegunud märk ei tööta', reset.redeem(t2).reason, 'expired');
on('★★ taastamine aegub 10 minutiga (link 15-ga) — ta annab KONTO ÜLE, mitte ei logi sisse',
   E.RESET_LIFETIME_MS, 10 * 60 * 1000);

const t3 = reset.ask('k1');
const t4 = reset.ask('k1');
on('★★ uus taotlus TÜHISTAB vanad — postkastis ei tohi olla viit kehtivat linki',
   reset.revokeOld('k1'), 2);
on('   ja siis ei tööta kumbki', [reset.redeem(t3).ok, reset.redeem(t4).ok], [false, false]);
on('★ vastus on alati sama', E.RESET_RESPONSE.startsWith('Kui konto'), true);

// ── 3. TOTP ─────────────────────────────────────────────────────────────
const secret = crypto.randomBytes(20);
const NOW = 1_700_000_000_000;
const code = E.totp(secret, { at: NOW });
on('★ kood on kuuekohaline', /^\d{6}$/.test(code), true);
on('★ sama ajaaken annab sama koodi', E.totp(secret, { at: NOW + 5000 }), code);
on('★★ JÄRGMINE aken annab TEISE koodi',
   E.totp(secret, { at: NOW + 31_000 }) === code, false);
on('★ teine saladus annab teise koodi',
   E.totp(crypto.randomBytes(20), { at: NOW }) === code, false);

on('★ õige kood läbib', E.checkTotp(secret, code, { at: NOW }).ok, true);
on('★★ eelmise akna kood läbib samuti (kellad ei ole täpsed)',
   E.checkTotp(secret, E.totp(secret, { at: NOW - 30_000 }), { at: NOW }).ok, true);
on('★★ aga KAHE akna tagune EI läbi — aken on kompromiss, mitte lahkus',
   E.checkTotp(secret, E.totp(secret, { at: NOW - 60_000 }), { at: NOW }).ok, false);
on('★ vale kood ei läbi', E.checkTotp(secret, '000000', { at: NOW }).ok === true, false);

const guard = E.makeTotpGuard();
on('★ värske kood ei ole kasutatud', guard.isUsed('k1', code), false);
guard.markUsed('k1', code);
on('★★ KASUTATUD kood on kasutatud — ka akna sees, ka õlalt piiluja jaoks',
   guard.isUsed('k1', code), true);
on('★ teise kasutaja jaoks ei ole', guard.isUsed('k2', code), false);

// ── 4. KLIENDIPOOLNE KOGEMUS ────────────────────────────────────────────
on('★★ olek küsitakse SERVERILT — küpsis on HttpOnly ja JS teda ei näe',
   E.STATE_PATH, 'GET /api/me');
on('suunamine sisselogitud kasutajale',
   E.redirectTarget({ signedIn: true, triedFrom: '/orders' }), '/orders');
on('★ sisse logimata suunatakse sisselogimisele koos tagasiteega',
   E.redirectTarget({ signedIn: false, triedFrom: '/orders' }),
   '/login?next=%2Forders');
on('★★★ AVATUD SUUNAMINE: absoluutne URL EI ole ohutu tee',
   E.isSafePath('https://kuri.ee'), false);
on('★★★ ja „//kuri.ee“ samuti EI OLE, kuigi ta algab kaldkriipsuga',
   E.isSafePath('//kuri.ee'), false);
on('★ tavaline suhteline tee on ohutu', E.isSafePath('/orders/42'), true);
on('★ kurakriipsuga tee ei ole', E.isSafePath('/\\kuri.ee'), false);
on('★★ ja ohtlik tagasitee asendatakse vaikesihiga',
   E.redirectTarget({ signedIn: true, triedFrom: '//kuri.ee' }), '/');

// ── 5. KUSTUTAMINE ──────────────────────────────────────────────────────
const withOrders = E.deletionPlan({ hasOrders: true });
const without = E.deletionPlan({ hasOrders: false });
on('★★ sessioonid kustutatakse ESIMESENA', withOrders.steps[0].includes('sessioonid'), true);
on('★★ ostudega kontot ei saa täielikult kustutada', withOrders.canFullyDelete, false);
on('   ja ostud ANONÜMISEERITAKSE', withOrders.steps[1].includes('anonümiseeri'), true);
on('★ ostudeta konto saab täielikult kaduda', without.canFullyDelete, true);
// ★ Mida täpselt kustutatakse ja mis jääb, on dokumendi tabelis. Siin
//   kontrollime PLAANI, mis on funktsioon.
on('★★ plaan nimetab anonümiseerimise, kui oste on',
   withOrders.steps.some((x) => x.includes('anonümiseeri')), true);
on('★ ja ostudeta plaan seda ei tee',
   without.steps.some((x) => x.includes('anonümiseeri')), false);

console.log(`${ok} kontrolli OK` + (broken.length ? `, ${broken.length} KATKI` : ''));
broken.forEach((x) => console.log('   !! ' + x));
process.exit(broken.length ? 1 : 0);
