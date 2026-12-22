// C11 Ex1 — ETTE ANTUD paroolialus. Seda faili sa ei kirjuta.
//
// ★ MIKS SEE SINULE ANTAKSE. Loeng 11 näitas mõlemad läbi: võrdlus
//   `timingSafeEqual`-iga ja sisselogimine, mis räsib ka olematu kasutaja
//   puhul. Nende ümberkirjutamine ei ole hindamise väärt — aga nende
//   MÕÕTMINE on. Sinu töö on tõestada, et siin EI OLE ajaleket, ja
//   näidata kõrvuti ühte, kus ta ON (`signInNaive`).
//
// ★ check-password.js loeb KÕIKE sinu security/password.js-ist: ekspordi
//   sealt `check` edasi ja kirjuta oma `signIn(credentials, { findUser })`,
//   mis kutsub siinset `signIn`-i sinu `FAKE_HASH`-i ja `SAME_ERROR`-iga.
//
// ★ RÄSI VORMING ON SIIN KOKKU LEPITUD, sest `check` peab teda lugema:
//
//     scrypt$<N>$<r>$<p>$<sool base64>$<võti base64>
//
//   Sinu `hash()` peab täpselt selle kuju tootma. Ilma seadeteta räsi ei
//   ole hiljem kontrollitav — töömahutegurit ei saa siis KUNAGI tõsta.

import crypto from 'node:crypto';

// Ainus seade, mida KONTROLLIMINE vajab: ülejäänud (N, r, p) tulevad
// räsi seest. Seepärast ei sõltu see fail sinu DEFAULTS-ist.
const MAXMEM = 512 * 1024 * 1024;

export function check(password, stored) {
  return new Promise((resolve, reject) => {
    const parts = String(stored).split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return resolve(false);
    const [, N, r, p, salt64, key64] = parts;
    const salt = Buffer.from(salt64, 'base64');
    const expected = Buffer.from(key64, 'base64');
    crypto.scrypt(password.normalize('NFC'), salt, expected.length,
                  { N: Number(N), r: Number(r), p: Number(p), maxmem: MAXMEM },
                  (err, key) => {
        if (err) return reject(err);
        // ★★ `===` VÕRDLUS LEKITAB. Ta lõpetab esimese erineva baidi peal,
        //    ja see aeg on mõõdetav. `timingSafeEqual` võrdleb ALATI lõpuni.
        //
        // ★★★ JA SEDA REEGLIT EI SUUDA ÜKSKI SIINNE KONTROLL JÕUSTADA.
        //    Ma süstisin `timingSafeEqual` välja ja asendasin ta sõnevõrdlusega:
        //    proovijooks jäi TÄIESTI ROHELISEKS. Vastus on mõlemal identne —
        //    erineb ainult AEG, ja see vahe on nanosekundites, samal ajal kui
        //    scrypt ise võtab 160 ms. Ta upub mürasse.
        //
        //    See on üks väheseid kohti kogu kursusel, kus ÕIGSUST EI SAA
        //    TÕESTADA JOOKSUTAMISEGA. Teda jõustab ainult lugemine — ja
        //    seepärast on ta siin kommentaarina välja öeldud, mitte vaikimisi
        //    eeldatud.
        resolve(key.length === expected.length && crypto.timingSafeEqual(key, expected));
      });
  });
}

export async function signIn({ email, password },
                                { findUser, fakeHash, sameError }) {
  const user = await findUser(String(email).trim().toLowerCase());
  // ★ SIIN ON KOGU MÕTE: räsime ka siis, kui kasutajat ei ole.
  const stored = user ? user.passwordHash : fakeHash;
  const matches = await check(String(password), stored);
  if (!user || !matches) return { ok: false, err: sameError };
  return { ok: true, userId: user.id, role: user.role };
}
