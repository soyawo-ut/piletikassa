import { randomUUID } from 'node:crypto';
import { safeEquals } from './mongo.js';

export const INTERFACE = ['findAll', 'readTotal', 'findById', 'add', 'update', 'remove'];

export function backendFits(backend) {
  if (!backend || typeof backend !== 'object') return { fits: false, missing: [...INTERFACE] };
  const missing = INTERFACE.filter((name) => typeof backend[name] !== 'function');
  return { fits: missing.length === 0, missing };
}

const TO_MONGO = { starts_at: 'startsAt', seat_count: 'seatCount' };

function toRow(doc) {
  if (!doc) return null;
  return {
    id: String(doc._id),
    name: doc.name,
    starts_at: doc.startsAt ?? null,
    price: doc.price,
    seat_count: doc.seatCount ?? null,
  };
}

function toDocument(fields) {
  const out = {};
  for (const [key, value] of Object.entries(fields)) {
    if (key === 'id' || key === '_id') continue;
    out[TO_MONGO[key] ?? key] = value;
  }
  return out;
}

export function mongoBackend(db) {
  const events = db.collection('events');
  const projection = { name: 1, startsAt: 1, price: 1, seatCount: 1 };
  return {
    async findAll({ page = 1, per = 20 } = {}) {
      const docs = await events.find({}, { projection })
        .sort({ startsAt: 1, _id: 1 })
        .skip((page - 1) * per)
        .limit(per)
        .toArray();
      return docs.map(toRow);
    },
    async readTotal() {
      return events.countDocuments({});
    },
    async findById(id) {
      return toRow(await events.findOne({ _id: safeEquals(id) }, { projection }));
    },
    async add(row) {
      const doc = { _id: row.id ?? randomUUID(), ...toDocument(row) };
      await events.insertOne(doc);
      return toRow(doc);
    },
    async update(id, changes) {
      const doc = await events.findOneAndUpdate(
        { _id: safeEquals(id) },
        { $set: toDocument(changes) },
        { returnDocument: 'after', projection },
      );
      return toRow(doc);
    },
    async remove(id) {
      const result = await events.deleteOne({ _id: safeEquals(id) });
      return result.deletedCount === 1;
    },
  };
}

export const PORTABLE = {
  yes: [
    'CRUD kuue meetodi kaudu: teenusekiht ei näe vahet',
    'lehekülgedeks jagamine stabiilse teisese võtmega',
    'id järgi lugemine ja null puuduva rea korral',
    'väljanimed ja tüübid lepingus (starts_at, seat_count)',
    'tingimus filtris: ühe kirje muutmine ilma tehinguta',
  ],
  no: [
    'JOIN: Firestore ei oska, MongoDB teeb $lookup-iga, SQL teeb ise',
    'reaalajakuulaja: kliendis ainult Firestore',
    'koondamiskonveier: igal andmebaasil oma keel (GROUP BY, $group, count/sum/avg)',
    'tehingu ulatus: SQL kõik, MongoDB replikatsioonikomplektis, Firestore päring kuni 10 MiB',
    'skeemipiirangud: SQL jõustab, kaks teist ainult siis, kui eraldi seadistad',
  ],
};

export const CRITERIA = [
  {
    question: 'Kas kaks ostjat võivad sama koha korraga osta?',
    sql: 'ei: rea lukk või tingimus WHERE-is',
    mongo: 'ei: tingimus filtris, mitme dokumendi puhul tehing',
    firestore: 'ei: tehing loeb ja kirjutab, konflikti korral kordab',
  },
  {
    question: 'Kas peab tegema aruandeid suvaliste rühmituste kaupa?',
    sql: 'jah: GROUP BY ja JOIN on keele osa',
    mongo: 'jah: koondamiskonveier, $group ja $lookup',
    firestore: 'EI OSKA: ainult count, sum ja average, rühmitamist ei ole',
  },
  {
    question: 'Kas klient peab muutusi nägema ilma uuesti küsimata?',
    sql: 'ainult oma lahendusega (WebSocket + teavitus)',
    mongo: 'change stream serveris, kliendini tuleb ise tuua',
    firestore: 'jah: onSnapshot otse kliendis',
  },
  {
    question: 'Kas andmete kuju muutub sageli?',
    sql: 'iga muutus on migratsioon',
    mongo: 'uus väli ei vaja migratsiooni, $jsonSchema valvab ainult nõutut',
    firestore: 'uus väli ei vaja migratsiooni, reeglid valvavad kliendi kirjutusi',
  },
  {
    question: 'Kes hoiab serverit ja kui palju see maksab?',
    sql: 'sina või hallatud teenus, hind serveri järgi',
    mongo: 'sina või Atlas, hind klastri järgi',
    firestore: 'Google; hind iga lugemise ja kirjutuse järgi',
  },
];

export function advise({ strictConsistency, reports, realtime = false, shapeStable = true }) {
  if (strictConsistency) return 'SQL';
  if (realtime && !reports) return 'Firestore';
  if (reports && shapeStable === false) return 'MongoDB';
  if (reports) return 'SQL';
  return realtime ? 'Firestore' : 'MongoDB';
}

export function hybridOk({ sources, syncOneWay }) {
  if (sources > 1) {
    return { ok: false, reason: 'kaks algallikat lähevad lahku: kumbki võtab kirjutusi vastu ja keegi ei tea, kumb on õige' };
  }
  if (!syncOneWay) {
    return { ok: false, reason: 'kahesuunaline sünkroon teeb koopiast teise tõe: konfliktid lähevad lahku' };
  }
  return { ok: true, reason: 'üks tõde kirjutab, teine andmebaas on ainult lugemiseks tehtud koopia' };
}

export const MIGRATION_STEPS = [
  'kirjuta mõlemasse: uus kirjutus läheb vanasse ja uude, lugemine jääb vanast',
  'kopeeri ajalugu uude ja võrdle kirjete arvu ning summasid',
  'loe uuest; vana jääb võrdluseks ja tagasiteeks',
  'lõpeta vanasse kirjutamine, aga hoia vana ALLES, kuni uus on end tõestanud',
  'kustuta vana andmebaas — ainus samm, mida tagasi pöörata ei saa',
];
