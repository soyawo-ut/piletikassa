// C11 Ex5 — ETTE ANTUD proovijooks.  node check-permissions.js
import { createHash } from 'node:crypto';
import * as O from '../security/permissions.js';

let ok = 0; const broken = [];
const on = (t, a, b) => { (JSON.stringify(a) === JSON.stringify(b)) ? ok++
  : broken.push(`${t}: sain ${JSON.stringify(a)}, ootasin ${JSON.stringify(b)}`); };

// ★ Avalike marsruutide arv on siin SÕRMEJÄLJENA, mitte kirjas: see fail on sul
//   käes, ja nimekiri on sinu koostada. Vale lahtri korral ütleb kontroll, MIS lahter.
const fingerprint = (s) => createHash('sha256').update(s).digest('hex').slice(0, 12);
const cellOk = (label, key, value, expected) => {
  if (fingerprint(`${key}:${value}`) === expected) ok++;
  else broken.push(`${label} ${key}: ${JSON.stringify(value)} ei pea paika`);
};

const WATCHDOG_MS = Number(process.env.WATCHDOG_MS ?? 60000);
setTimeout(() => {
  console.log(`   !! JOOKS RIPUB üle ${WATCHDOG_MS / 1000} s.`);
  process.exit(1);
}, WATCHDOG_MS);

// ── 1. VAHEVARA ─────────────────────────────────────────────────────────
const sessions = new Map([['s-mari', { userId: 'k1', role: 'organizer' }],
                            ['s-jaan', { userId: 'k2', role: 'organizer' }],
                            ['s-adm', { userId: 'k9', role: 'admin' }]]);
const auth = O.makeAuth({ readSession: async (id) => sessions.get(id) ?? null });

const makeRequest = (cookie, method = 'GET', path = '/api/orders') => ({
  method: method, path, headers: cookie ? { cookie: `__Host-session=${cookie}` } : {} });

const p1 = makeRequest('s-mari');
await auth(p1, {}, () => {});
on('★ vahevara lisab kasutaja päringule', p1.user.id, 'k1');
on('   koos rolliga', p1.user.role, 'organizer');

const p2 = makeRequest(null);
await auth(p2, {}, () => {});
on('★★ kasutaja on ALATI olemas — null, mitte undefined', p2.user, null);

const p3 = makeRequest('ei-ole');
await auth(p3, {}, () => {});
on('★ tundmatu sessioon -> null', p3.user, null);

on('küpsis loetakse mitme seast',
   O.readCookie('other=1; __Host-session=abc; third=2', '__Host-session'), 'abc');
on('★ puuduv küpsis -> null', O.readCookie('other=1', '__Host-session'), null);
on('★ küpsiseid ei ole üldse -> null', O.readCookie(undefined, '__Host-session'), null);

// ── 2. ★★ 401 JA 403 ON ERI ASJAD ───────────────────────────────────────
on('★★ sisse logimata -> 401 (logi sisse)', O.requireSignIn(p2).code, 401);
on('★ sisse loginud -> ok', O.requireSignIn(p1).ok, true);
on('★★ sisse loginud, aga ei tohi -> 403 (ära proovi uuesti)',
   O.requirePermission(p1, 'user:manage').code, 403);
on('★ sisse logimata õiguse küsimisel -> ikka 401, mitte 403',
   O.requirePermission(p2, 'event:view').code, 401);
on('★ lubatud õigus läbib', O.requirePermission(p1, 'event:create').ok, true);

// ── 3. ROLL EI OLE ÕIGUS ────────────────────────────────────────────────
on('★ tundmatu roll -> külalise õigused', O.permissionsOf('midagi-muud'), []);
on('★ korraldaja EI TOHI kasutajaid hallata',
   O.may({ role: 'organizer' }, 'user:manage'), false);
on('★ admin tohib', O.may({ role: 'admin' }, 'user:manage'), true);
on('★★ korraldajal on update_own, aga MITTE update_all',
   [O.may({ role: 'organizer' }, 'event:update_own'),
    O.may({ role: 'organizer' }, 'event:update_all')], [true, false]);
on('★ kasutaja ei tohi sündmust luua', O.may({ role: 'user' }, 'event:create'), false);
on('★ null-kasutaja ei tohi midagi', O.may(null, 'event:view'), false);
on('★ nelja rolli õigused on kirjas', Object.keys(O.ROLES).length, 4);

// ── 4. ★★★ IDOR: OBJEKTITASEMEL ÕIGUS ───────────────────────────────────
const mariEvent = { id: 's1', ownerId: 'k1' };
const jaanEvent = { id: 's2', ownerId: 'k2' };
const mari = { id: 'k1', role: 'organizer' };
const jaan = { id: 'k2', role: 'organizer' };
const admin = { id: 'k9', role: 'admin' };

on('★ oma sündmust tohib muuta',
   O.mayWithObject(mari, 'event:update', mariEvent), { ok: true, base: 'owner' });
on('★★★ VÕÕRAST sündmust EI TOHI — ja seda ROLLIKONTROLL EI PÜÜA',
   O.mayWithObject(mari, 'event:update', jaanEvent).ok, false);
on('★★★ ja vastus on 404, mitte 403 — muidu saab tellimusi loendada',
   O.mayWithObject(mari, 'event:update', jaanEvent).code, 404);
on('★★ aga rollikontroll ütleb MÕLEMAL juhul „tohib“',
   O.may(mari, 'event:update_own'), true);
on('★ admin tohib kõiki',
   O.mayWithObject(admin, 'event:update', jaanEvent),
   { ok: true, base: 'all' });
on('★ jaan tohib oma oma', O.mayWithObject(jaan, 'event:update', jaanEvent).ok, true);
on('★ olematu objekt -> 404', O.mayWithObject(mari, 'event:update', null).code, 404);
on('★ sisse logimata -> 401', O.mayWithObject(null, 'event:update', mariEvent).code, 401);

// ── 5. ★★ VAIKIMISI KEELATUD ────────────────────────────────────────────
on('★ avalik marsruut läbib ilma sisselogimiseta',
   O.protectedByDefault({ ...makeRequest(null, 'GET', '/api/events'), user: null }).ok, true);
on('★ id-ga avalik marsruut samuti',
   O.isPublic('GET', '/api/events/42'), true);
on('★★ VALE MEETOD samal teel EI OLE avalik', O.isPublic('DELETE', '/api/events/42'), false);
on('★★ eri pikkusega tee ei klapi', O.isPublic('GET', '/api/events/42/seats'), false);
on('★★★ UUS marsruut, mida keegi nimekirja ei pannud, on KAITSTUD',
   O.protectedByDefault({ ...makeRequest(null, 'GET', '/api/reports'), user: null }).code, 401);
on('★ ja sisselogituna ta läbib',
   O.protectedByDefault({ ...makeRequest(null, 'GET', '/api/reports'), user: mari }).ok, true);
cellOk('★ avalike marsruutide arv', 'PUBLIC.length', String(O.PUBLIC?.length), 'f0984fca7fa1');

// ── 6. LIIDES EI OLE KONTROLL ───────────────────────────────────────────
on('★★ liidese eesmärk on KASUTAJAKOGEMUS, mitte turve',
   O.UI_ROLE.not_purpose.includes('server kontrollib'), true);
on('★ otsus tehakse serveris', O.UI_ROLE.checkResult.includes('serveris'), true);

console.log(`${ok} kontrolli OK` + (broken.length ? `, ${broken.length} KATKI` : ''));
broken.forEach((x) => console.log('   !! ' + x));
process.exit(broken.length ? 1 : 0);
