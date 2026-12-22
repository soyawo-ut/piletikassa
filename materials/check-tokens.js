// C11 Ex3 — ETTE ANTUD proovijooks.  node check-tokens.js
import crypto from 'node:crypto';
import * as M from '../security/tokens.js';

let ok = 0; const broken = [];
const on = (t, a, b) => { (JSON.stringify(a) === JSON.stringify(b)) ? ok++
  : broken.push(`${t}: sain ${JSON.stringify(a)}, ootasin ${JSON.stringify(b)}`); };

const WATCHDOG_MS = Number(process.env.WATCHDOG_MS ?? 60000);
setTimeout(() => {
  console.log(`   !! JOOKS RIPUB üle ${WATCHDOG_MS / 1000} s.`);
  process.exit(1);
}, WATCHDOG_MS);

const SECRET = crypto.randomBytes(32);
const NOW = 1_800_000_000;

// ── 1. EHITUS ───────────────────────────────────────────────────────────
const token = M.sign({ sub: 'k1', role: 'user' }, SECRET, { lifetimeS: 900 });
on('★ märgil on kolm osa', token.split('.').length, 3);

const [header64, body64] = token.split('.');
const body = JSON.parse(Buffer.from(body64, 'base64url').toString('utf8'));
on('★★ SISU ON LOETAV ILMA SALADUSETA — JWT ei ole krüpteeritud',
   [body.sub, body.role], ['k1', 'user']);
on('★ väljastaja, aegumine ja jti on kohal',
   [typeof body.iss, typeof body.exp, typeof body.jti], ['string', 'number', 'string']);
on('★ päis ütleb algoritmi',
   JSON.parse(Buffer.from(header64, 'base64url').toString('utf8')).alg, 'HS256');

// ── 2. ★★ KONTROLL ──────────────────────────────────────────────────────
on('korras märk läbib', M.verifyToken(token, SECRET).ok, true);
on('★ ja annab sisu tagasi', M.verifyToken(token, SECRET).content.sub, 'k1');
on('★ vale saladus -> allkiri ei klapi',
   M.verifyToken(token, crypto.randomBytes(32)).err, 'signature');

// ★★ „alg: none“ RÜNNAK — päis muudetakse, allkiri visatakse ära.
const noneToken = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url') +
                 '.' + body64 + '.';
on('★★★ „alg: none“ märk LÜKATAKSE TAGASI', M.verifyToken(noneToken, SECRET).err, 'algorithm');

// ★★ MUUDETUD SISU: roll tõstetakse adminiks.
const evilBody = Buffer.from(JSON.stringify({ ...body, role: 'admin' })).toString('base64url');
const evilToken = `${header64}.${evilBody}.${token.split('.')[2]}`;
on('★★★ SISU MUUTMINE murrab allkirja', M.verifyToken(evilToken, SECRET).err, 'signature');

// ★ AEGUMINE
const old = M.sign({ sub: 'k1' }, SECRET, { lifetimeS: 1 });
on('★ aegunud märk lükatakse tagasi',
   M.verifyToken(old, SECRET, { now: Math.floor(Date.now() / 1000) + 3600 }).err,
   'expired');
on('★ vale väljastaja lükatakse tagasi',
   M.verifyToken(token, SECRET, { issuer: 'keegi-teine' }).err, 'issuer');
on('★ prügi -> kuju, mitte krahh', M.verifyToken('a.b', SECRET).err, 'format');
on('★ mitte-base64 sisu -> kuju', M.verifyToken('!!!.???.###', SECRET).err, 'format');

// ★ KÕRVUTUS (sessioon vs märk) on dokumendis, mitte koodis — tabelit ei
//   saa jooksutada. Siin kontrollime seda, mida SAAB: et märk kannab
//   ise kogu oma olekut ja server ei pea temast midagi mäletama.
const otherServer = M.verifyToken(token, SECRET);
on('★★ MÄRK ON ISESEISEV — teda saab kontrollida ilma ühegi hoidlata',
   [otherServer.ok, otherServer.content.sub], [true, 'k1']);
on('★ ja kogu sisu tuleb märgi seest', otherServer.content.role, 'user');

// ── 4. ★★ TÜHISTAMINE ───────────────────────────────────────────────────
let at = NOW;
const list = M.makeRevocationList({ now: () => at });
const content = M.verifyToken(token, SECRET).content;
list.revoke(content);
on('★★ tühistatud märk on nimekirjas', list.isRevoked(content.jti), true);
on('★ teine märk ei ole', list.isRevoked('midagi-muud'), false);
on('★★ AGA märk ise on ENDISELT kehtiv allkirja järgi — '
   + 'tühistamine ei ole MÄRGI omadus, ta on SERVERI oma',
   M.verifyToken(token, SECRET).ok, true);

at = content.exp + 1;
on('★★ aegunud märki ei pea enam tühistama — nimekiri PUHASTUB', list.cleanup(), 1);
on('   ja jääb tühjaks', list.size(), 0);

// ── 5. VÄRSKENDUSMÄRK ON ÜHEKORDNE ──────────────────────────────────────
const chain = M.makeRefreshChain();
const a1 = chain.issue();
const a2 = chain.use(a1.token);
on('★ värskendamine annab uue märgi', a2.ok, true);
on('★ ja ta jääb SAMASSE ahelasse', a2.chainId, a1.chainId);
const repeat = chain.use(a1.token);
on('★★★ SAMA värskendusmärgi teine kasutus = VARGUS', repeat.ok, false);
on('   ja põhjendus ütleb, et ahel tühistati',
   repeat.reason.includes('ahel tühistatud'), true);
on('★★★ ja terve ahel on surnud — ka VARASTATUD uus märk ei tööta',
   chain.use(a2.token).ok, false);
on('tundmatu märk -> tundmatu', chain.use('prügi').reason, 'unknown');

// ── 6. OAuth 2.0 JA OpenID Connect ──────────────────────────────────────
on('★ voog on seitse sammu', M.FLOW.length, 7);
on('★★ scope sisaldab openid — muidu ei ole see AUTENTIMINE',
   M.FLOW[0].includes('openid'), true);
on('★★ parool ei puutu meie serverit', M.FLOW.some((x) => x.includes('ei puutu')), true);
on('★★ ja LÕPUKS luuakse MEIE oma sessioon, mitte ei hoita pakkuja märki',
   M.FLOW[6].includes('MEIE oma sessioon'), true);

const s1 = M.makeState(), s2 = M.makeState();
on('★ state on juhuslik', s1 === s2, false);
on('★ ja piisavalt pikk', s1.length >= 40, true);

const pkce = M.makePkce();
on('★ PKCE meetod on S256, mitte plain', pkce.method, 'S256');
on('★★ verifier ja challenge on ERI väärtused', pkce.verifier === pkce.challenge, false);
on('★★ ja challenge on verifieri SHA-256',
   M.checkPkce(pkce.verifier, pkce.challenge), true);
on('★★★ vale verifier EI KLAPI — lekkinud kood on ilma temata kasutu',
   M.checkPkce(M.makePkce().verifier, pkce.challenge), false);

console.log(`${ok} kontrolli OK` + (broken.length ? `, ${broken.length} KATKI` : ''));
broken.forEach((x) => console.log('   !! ' + x));
process.exit(broken.length ? 1 : 0);
