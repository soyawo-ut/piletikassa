import { BSON } from 'mongodb';

export const FAMILIES = {
  document: {
    example: 'MongoDB, Firestore, CouchDB',
    fits: 'sündmus koos kohtadega: üks lugemine annab kogu lehe',
    bad_for: 'palju-mitmele seosed, kus sama fakt kuulub mitmele dokumendile',
  },
  key_value: {
    example: 'Redis, Memcached, DynamoDB lihtvõtmega',
    fits: 'sessioon, vahemälu ja loendur, mida loetakse alati võtme järgi',
    bad_for: 'iga päring, mis ei tea võtit: väärtuse sisu järgi otsida ei saa',
  },
  column: {
    example: 'Cassandra, HBase, ScyllaDB',
    fits: 'tohutu kirjutamisvoog ajajärjestuses, näiteks piletiskannerite logi',
    bad_for: 'ad hoc päringud ja JOIN: päring tuleb ette teada ja võtme järgi kujundada',
  },
  graph: {
    example: 'Neo4j, Amazon Neptune, ArangoDB',
    fits: 'seosed ise on andmed: kes külastas samu sündmusi mis mina',
    bad_for: 'suured agregaadid ja aruanded üle kogu andmehulga',
  },
};

export const DOC_LIMIT = 16 * 1024 * 1024;
export const NEST_MAX = 100;

export function normalized(event, seats) {
  return {
    events: [{
      id: event.id,
      name: event.name,
      startsAt: event.startsAt,
      price: event.price,
      venueId: event.venueId,
    }],
    seats: seats.map((seat) => ({ ...seat, eventId: event.id })),
  };
}

export function denormalized(event, seats) {
  return {
    events: [{
      id: event.id,
      name: event.name,
      startsAt: event.startsAt,
      price: event.price,
      venue: { name: event.venueName, city: event.venueCity },
      seats: seats.map(({ id, row, number, sold }) => ({ id, row, number, sold })),
    }],
  };
}

export function duplicationCost({ copies, changesPerDay, readsPerDay }) {
  const writes = copies * changesPerDay;
  const savedReads = readsPerDay;
  const worth = savedReads > writes;
  const reason = worth
    ? `${copies} koopiat x ${changesPerDay} muutust = ${writes} kirjutust päevas, ` +
      `aga koopia säästab ${savedReads} lugemist: koopia tasub`
    : `${copies} koopiat x ${changesPerDay} muutust = ${writes} kirjutust päevas ` +
      `ja säästab ainult ${savedReads} lugemist: hoia viitena`;
  return { writes, savedReads, worth, reason };
}

export function checkSize(document) {
  const bytes = BSON.calculateObjectSize(document);
  return { bytes, fits: bytes <= DOC_LIMIT, share: bytes / DOC_LIMIT };
}

export function growingArray({ name, growsPerDay, bounded }) {
  if (bounded) {
    return { name, advice: 'can nest', reason: `${name}: arvul on ülempiir, dokument ei kasva lõputult` };
  }
  return {
    name,
    advice: 'own collection',
    reason: `${name}: ${growsPerDay} uut päevas ja miski ei peata kasvu; ` +
      'massiiv jõuab 16 MB piirini ja iga kirjutus kirjutab kogu dokumendi',
  };
}

export function pickShape({ readTogether, childrenAvg, childrenGrow, childrenQueriedAlone = false }) {
  if (!readTogether || childrenGrow || childrenQueriedAlone || childrenAvg > NEST_MAX) {
    return 'reference';
  }
  return 'nested';
}
