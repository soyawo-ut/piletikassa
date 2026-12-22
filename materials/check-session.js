// C11 Ex2 — ETTE ANTUD proovijooks.  node check-session.js
import { makeClock } from './fake-authenticator.js';
import * as S from '../security/session.js';

let ok = 0; const broken = [];
const on = (t, a, b) => { (JSON.stringify(a) === JSON.stringify(b)) ? ok++
  : broken.push(`${t}: sain ${JSON.stringify(a)}, ootasin ${JSON.stringify(b)}`); };

const WATCHDOG_MS = Number(process.env.WATCHDOG_MS ?? 60000);
setTimeout(() => {
  console.log(`   !! JOOKS RIPUB üle ${WATCHDOG_MS / 1000} s.`);
  process.exit(1);
}, WATCHDOG_MS);

// ── 1. ID ON SALADUS ────────────────────────────────────────────────────
const ids = new Set(Array.from({ length: 2000 }, () => S.makeId()));
on('★★ 2000 id-d on KÕIK erinevad', ids.size, 2000);
on('★ id on 256-bitine (base64url, 43 märki)', S.makeId().length, 43);
on('★ ja ta ei sisalda täidet ega kaldkriipse',
   /^[A-Za-z0-9_-]+$/.test(S.makeId()), true);

// ── 2. HOIDLA ON SERVERIS ───────────────────────────────────────────────
const clock = makeClock(1_700_000_000_000);
const store = S.makeMemoryStore({ now: clock.now });

const id1 = await store.make('k1', { lifetimeMs: 60_000, ip: '1.2.3.4' });
on('sessioon on loetav', (await store.read(id1)).userId, 'k1');
on('★ olematu id -> null', await store.read('ei-ole'), null);

clock.next(61_000);
on('★★ AEGUNUD sessioon ei ole loetav — kontroll käib LUGEMISEL',
   await store.read(id1), null);
on('   ja aegunu koristati kohe ära', store.size(), 0);

const id2 = await store.make('k1', { lifetimeMs: 60_000 });
const id3 = await store.make('k1', { lifetimeMs: 60_000 });
const id4 = await store.make('k2', { lifetimeMs: 60_000 });
on('★★ „logi kõikjalt välja“ tapab AINULT selle kasutaja sessioonid',
   await store.deleteUser('k1'), 2);
on('   ja teise kasutaja oma jääb alles', (await store.read(id4)).userId, 'k2');
on('kustutatud id ei ole loetav', await store.read(id2), null);
on('remove tagastab false, kui midagi ei olnud', await store.remove(id3), false);

// ── 3. ★★ KÜPSISE ATRIBUUDID ────────────────────────────────────────────
const p = S.cookieOptions({ lifetimeMs: 3600_000 });
const line = S.cookieLine('abc', p);
on('★★ HttpOnly on kohal — see teeb XSS-i sessioonivarguse jaoks kasutuks',
   line.includes('HttpOnly'), true);
on('★★ Secure on kohal', line.includes('Secure'), true);
on('★★ SameSite on kohal', line.includes('SameSite=Lax'), true);
on('★ Max-Age on SEKUNDITES, mitte millisekundites', line.includes('Max-Age=3600'), true);
on('★★ Domain PUUDUB meelega — muidu kehtiks küpsis kõigil alamdomeenidel',
   line.toLowerCase().includes('domain'), false);
on('★★ nimi kannab __Host- eesliidet (brauser jõustab Secure + Path=/)',
   S.COOKIE_NAME.startsWith('__Host-'), true);
on('★ Path on täpselt „/“ — __Host- nõuab seda', line.includes('Path=/;'), true);

const remove = S.clearLine();
on('★★ väljalogimise küpsisel on Max-Age=0', remove.includes('Max-Age=0'), true);
on('★★ ja KÕIK atribuudid klapivad — muidu brauser ei leia teda üles',
   ['Path=/', 'SameSite=Lax', 'HttpOnly', 'Secure'].every((x) => remove.includes(x)), true);

// ── 4. ★★ SAMESITE VAATAB SAITI, MITTE PORTI ────────────────────────────
on('★★ localhost:3000 ja localhost:5173 on SAMA SAIT',
   S.sameSiteFor('http://localhost:3000/a', 'http://localhost:5173/b'), true);
on('★ eri host on eri sait',
   S.sameSiteFor('https://piletikassa.ee', 'https://kuri.ee'), false);
on('★ eri skeem on eri sait',
   S.sameSiteFor('http://piletikassa.ee', 'https://piletikassa.ee'), false);
on('★ kolm SameSite-väärtust on kirjeldatud', Object.keys(S.SAMESITE).length, 3);
on('★ None NÕUAB Secure', S.SAMESITE.None.includes('Secure'), true);

// ── 5. ★★ SESSIOONI FIKSEERIMINE ────────────────────────────────────────
const beforeSignIn = await store.make('anon', { lifetimeMs: 60_000 });
const after = await S.bindSignIn(store, beforeSignIn, 'k9', { lifetimeMs: 60_000 });
on('★★ sisselogimine annab UUE id', after === beforeSignIn, false);
on('★★ ja vana id EI TÖÖTA enam', await store.read(beforeSignIn), null);
on('   uus id kuulub õigele kasutajale', (await store.read(after)).userId, 'k9');

// ── 6. KAKS AEGUMIST, MITTE ÜKS ─────────────────────────────────────────
const s = { expires: clock.now() + 3600_000 };
on('värske sessioon kehtib',
   S.isValid(s, { now: clock.now(), lastSeen: clock.now() }).valid, true);
on('★★ tegevusetus tapab sessiooni ENNE absoluutset aegumist',
   S.isValid(s, { now: clock.now(), lastSeen: clock.now() - 31 * 60_000 }),
   { valid: false, reason: 'idle' });
on('★★ absoluutne aegumine tapab ka AKTIIVSE sessiooni',
   S.isValid({ expires: clock.now() - 1 },
               { now: clock.now(), lastSeen: clock.now() }).reason,
   'absolute');
on('★ ainult absoluutne aegumine tähendab, et varastatud küpsis kehtib lõpuni',
   S.LIFETIME.idle < S.LIFETIME.absolute, true);

console.log(`${ok} kontrolli OK` + (broken.length ? `, ${broken.length} KATKI` : ''));
broken.forEach((x) => console.log('   !! ' + x));
process.exit(broken.length ? 1 : 0);
