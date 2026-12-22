// C11 — ETTE ANTUD. Võlts-autentija (passkey) proovijooksudele.
//
// ★ MIKS TA OLEMAS ON. Päris passkey elab telefoni turvakiibis ja teda ei
//   saa skriptist kutsuda. Aga WebAuthn-i SERVERIPOOLNE osa on lihtsalt
//   krüptograafia — ja seda saab täiesti päriselt kontrollida, kui keegi
//   teeb autentija tööd ära.
//
// ★★ SIIN EI OLE ÜHTKI VÕLTSITUD ALLKIRJA. Võti on päris P-256 võtmepaar,
//    allkiri on päris ECDSA ja server kontrollib teda päris `crypto.verify`-ga.
//    Võlts on ainult SEE, ET SÕRMEJÄLGE EI KÜSITA.
import crypto from 'node:crypto';

export const RP_ID = 'piletikassa.ee';
export const ORIGIN = 'https://piletikassa.ee';

/** Loob „seadme“: P-256 võtmepaar, mis jääb siia ja mida server ei näe. */
export function makeAuthenticator({ rpId = RP_ID, origin = ORIGIN } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  let counter = 0;

  const authData = ({ up = true, uv = true, wrongRpId = null }) => {
    const hash = crypto.createHash('sha256').update(wrongRpId ?? rpId).digest();
    const flags = Buffer.from([(up ? 0x01 : 0) | (uv ? 0x04 : 0)]);
    const l = Buffer.alloc(4);
    l.writeUInt32BE(counter);
    return Buffer.concat([hash, flags, l]);
  };

  const clientData = (type, challenge, wrongOrigin = null) =>
    Buffer.from(JSON.stringify({
      type, challenge: challenge, origin: wrongOrigin ?? origin, crossOrigin: false,
    }));

  return {
    publicKey: publicKey.export({ type: 'spki', format: 'pem' }),

    /** Registreerimine: „loo mulle võti sellel saidil“. */
    register(challenge, options = {}) {
      counter += 1;
      return {
        clientDataJSON: clientData('webauthn.create', challenge, options.wrongOrigin),
        authData: authData(options),
        publicKey: publicKey.export({ type: 'spki', format: 'pem' }),
      };
    },

    /** Sisselogimine: allkirjasta authData || SHA-256(clientDataJSON). */
    signIn(challenge, options = {}) {
      if (!options.dontGrowCounter) counter += 1;
      const cd = clientData('webauthn.get', challenge, options.wrongOrigin);
      const ad = authData(options);
      const message = Buffer.concat([ad, crypto.createHash('sha256').update(cd).digest()]);
      const signer = crypto.createSign('SHA256');
      signer.update(message);
      signer.end();
      return {
        clientDataJSON: cd,
        authData: ad,
        signature: options.breakSignature
          ? crypto.randomBytes(70)
          : signer.sign(privateKey),
      };
    },

    /** Loenduri praegune seis — kloonikatse jaoks. */
    counterState() { return counter; },
  };
}

// ★ AJAKELL, mille saab ette kerida. Aegumist EI TESTITA `setTimeout`-iga:
//   test, mis magab 15 minutit, ei ole test.
export function makeClock(start = Date.now()) {
  let now = start;
  return { now: () => now, next: (ms) => { now += ms; return now; } };
}
