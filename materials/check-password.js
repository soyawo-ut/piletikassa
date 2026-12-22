// C11 Ex1 — ETTE ANTUD proovijooks.  node check-password.js
import * as P from '../security/password.js';

let ok = 0; const broken = [];
const on = (t, a, b) => { (JSON.stringify(a) === JSON.stringify(b)) ? ok++
  : broken.push(`${t}: sain ${JSON.stringify(a)}, ootasin ${JSON.stringify(b)}`); };

const WATCHDOG_MS = Number(process.env.WATCHDOG_MS ?? 120000);
setTimeout(() => {
  console.log(`   !! JOOKS RIPUB üle ${WATCHDOG_MS / 1000} s.`);
  process.exit(1);
}, WATCHDOG_MS);

const PASSWORD = 'Piletikassa-2026-pikk';

// ── 1. RÄSI ────────────────────────────────────────────────────────────
const r1 = await P.hash(PASSWORD);
const r2 = await P.hash(PASSWORD);
on('★★ sama parool annab ERI räsi (sool on igal oma)', r1 === r2, false);
on('★ seaded on räsi sees, muidu ei saa N-i kunagi tõsta',
   r1.startsWith(`scrypt$${P.DEFAULTS.N}$`), true);
on('räsi kontrollib ennast', await P.check(PASSWORD, r1), true);
on('vale parool ei klapi', await P.check(PASSWORD + 'x', r1), false);
on('★ teise soolaga räsi klapib sama parooliga', await P.check(PASSWORD, r2), true);
on('★ rikutud räsi -> false, mitte krahh', await P.check(PASSWORD, 'prügi'), false);
on('★ tundmatu algoritm -> false', await P.check(PASSWORD, 'md5$1$2$3$4$5'), false);
on('★ Unicode normaliseeritakse (ä kahel kujul on sama parool)',
   await P.check('pärn'.normalize('NFC'), await P.hash('pärn'.normalize('NFD'))),
   true);

// ── 2. ★★ TÖÖMAHUTEGUR MÕÕDETAKSE, MITTE KOPEERITAKSE ───────────────────
const TARGET_MS = 250;
const calibration = await P.calibrate(TARGET_MS);
console.log('   scrypt kalibreerimine sellel masinal:');
for (const p of calibration.attempts) {
  console.log(`      N=2^${p.cost}  ${String(p.ms).padStart(5)} ms`);
}
console.log(`   -> soovitus N=2^${calibration.cost} (${calibration.ms} ms)`);
const next = calibration.attempts.find((p) => p.cost === calibration.cost + 1);
on('★ kalibreerimine leidis suurima astme, mis jääb sihi sisse',
   calibration.ms <= TARGET_MS && (!next || next.ms > TARGET_MS), true);
on('★★ ja iga aste on eelmisest AEGLASEM (töömaht kasvab tõesti)',
   calibration.attempts.every((p, i) => i === 0 || p.ms >= calibration.attempts[i - 1].ms), true);

// ── 3. ★★ AJALEKE: KAS PUUDUV KASUTAJA VASTAB KIIREMINI? ────────────────
const users = new Map([['mari@piletikassa.ee', {
  id: 'k1', role: 'user', passwordHash: r1 }]]);
const findUser = async (e) => users.get(e) ?? null;

const measureTime = async (email) => {
  const durations = [];
  for (let i = 0; i < 5; i += 1) {
    const t0 = performance.now();
    await P.signIn({ email, password: 'vale-parool-siin' }, { findUser });
    durations.push(performance.now() - t0);
  }
  return durations.sort((a, b) => a - b)[2];        // mediaan
};
const exists = await measureTime('mari@piletikassa.ee');
const missing = await measureTime('ei-ole@piletikassa.ee');
const ratio = Math.max(exists, missing) / Math.max(1, Math.min(exists, missing));
console.log(`   sisselogimine: olemasolev ${Math.round(exists)} ms, ` +
            `puuduv ${Math.round(missing)} ms  (suhe ${ratio.toFixed(2)})`);
on('★★ puuduv ja olemasolev kasutaja vastavad SAMA KIIRESTI (suhe alla 1,5)',
   ratio < 1.5, true);

on('★ mõlemad annavad SAMA veateate',
   (await P.signIn({ email: 'ei-ole@x.ee', password: 'x' }, { findUser })).err,
   (await P.signIn({ email: 'mari@piletikassa.ee', password: 'x' }, { findUser })).err);
on('   ja see teade ei ütle, kumb oli vale', P.SAME_ERROR.includes('või'), true);

const inside = await P.signIn({ email: '  MARI@Piletikassa.EE ', password: PASSWORD },
                                { findUser });
on('★ e-post normaliseeritakse (tühikud ja suurtähed)', inside.ok, true);

// ── 3b. NAIIVNE KAKSIK: mõõteriist, mis NÄITAB leket ────────────────────
// Tema töö ei ole olla õige, vaid teha vahe NÄHTAVAKS. Ilma temata mõõdab
// tudeng ainult ühte arvu ja ei saa öelda, mille suhtes ta hea on.
const measureNaive = async (email) => {
  const durations = [];
  for (let i = 0; i < 5; i += 1) {
    const t0 = performance.now();
    await P.signInNaive({ email, password: 'vale-parool-siin' }, { findUser });
    durations.push(performance.now() - t0);
  }
  return durations.sort((a, b) => a - b)[2];
};
const nMissing = await measureNaive('ei-ole@piletikassa.ee');
console.log(`   naiivne: puuduv ${Math.round(nMissing)} ms  ` +
            `(õige oli ${Math.round(missing)} ms)`);
on('★★ naiivne vastab puuduvale kasutajale KORDADES kiiremini — see ON leke',
   nMissing < missing / 5, true);
on('★ ja teade on tal SAMA — sõnastus üksi ei paranda midagi',
   (await P.signInNaive({ email: 'ei-ole@x.ee', password: 'x' }, { findUser })).err,
   P.SAME_ERROR);

on('   ja tagastab kasutaja id ning rolli', [inside.userId, inside.role], ['k1', 'user']);

// ── 4. PAROOLINÕUDED ────────────────────────────────────────────────────
on('lühike parool keeldub', P.checkPassword('short').ok, false);
on('★ 15 märki läbib ILMA suurtähe- ja erimärginõudeta',
   P.checkPassword('viisteist märki').ok, true);
on('★ 14 märki keeldub', P.checkPassword('neliteist märk').ok, false);
on('★★ ÜLEMPIIR on kaitse, mitte tüütus (1 MB parool = teenusetõkestus)',
   P.checkPassword('x'.repeat(200)).ok, false);
const leaked = P.checkPassword('Parool1234567890', { denied: ['parool1234567890'] });
on('★ teadaolevalt lekkinud parool keeldub', leaked.ok, false);
on('   ja põhjendus ütleb, MIKS', leaked.errors[0].includes('lekkinud'),
   true);

// ── 5. RÄSI VANANEB ─────────────────────────────────────────────────────
const old = await P.hash(PASSWORD, { ...P.DEFAULTS, N: 2 ** 12 });
on('★★ nõrgema teguriga räsi VAJAB uuendamist', P.needsRehash(old), true);
on('★ praeguse teguriga oma ei vaja', P.needsRehash(r1), false);
on('★ ja vana räsi ikkagi TÖÖTAB (muidu ei saaks keegi sisse)',
   await P.check(PASSWORD, old), true);
on('tundmatu kuju vajab uuendamist', P.needsRehash('midagi muud'), true);

console.log(`${ok} kontrolli OK` + (broken.length ? `, ${broken.length} KATKI` : ''));
broken.forEach((x) => console.log('   !! ' + x));
process.exit(broken.length ? 1 : 0);
