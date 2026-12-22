export const DOC_LIMIT = 1024 * 1024;

export const seatId = (row, number) => `r${row}n${number}`;

export const PATHS = {
  events: 'events',
  event: (eventId) => `events/${eventId}`,
  seats: (eventId) => `events/${eventId}/seats`,
  seat: (eventId, row, number) => `events/${eventId}/seats/${seatId(row, number)}`,
};

export const INDEXES = [
  {
    collectionGroup: 'events',
    queryScope: 'COLLECTION',
    fields: [
      { fieldPath: 'venue.city', order: 'ASCENDING' },
      { fieldPath: 'startsAt', order: 'ASCENDING' },
    ],
  },
  {
    collectionGroup: 'events',
    queryScope: 'COLLECTION',
    fields: [
      { fieldPath: 'venue.city', order: 'ASCENDING' },
      { fieldPath: 'price', order: 'ASCENDING' },
      { fieldPath: 'startsAt', order: 'ASCENDING' },
    ],
  },
  {
    collectionGroup: 'seats',
    queryScope: 'COLLECTION_GROUP',
    fields: [{ fieldPath: 'sold', order: 'ASCENDING' }],
  },
];

export const CANNOT_DO = [
  'JOIN kahe kollektsiooni vahel: teine lugemine või denormaliseeritud koopia',
  'täistekstiotsing: vaja on välist otsingut (Algolia, Typesense)',
  'suvaline agregaat ja GROUP BY: on ainult count, sum ja average',
  'alamkollektsiooni lugemine koos vanemaga: iga tase on eraldi päring',
  'dokument üle 1 MB',
  'komposiitindeksita päring tootmises: indeks tuleb enne luua',
];

export function neededIndex({ collection, equalities = [], inequalities = [], order = [] }) {
  const fields = [...new Set([...equalities, ...inequalities, ...order])];
  return {
    collection,
    fields,
    composite: fields.length > 1,
    definition: {
      collectionGroup: collection,
      queryScope: 'COLLECTION',
      fields: fields.map((fieldPath) => ({ fieldPath, order: 'ASCENDING' })),
    },
  };
}

export async function makeEvent(db, eventId, data) {
  await db.doc(PATHS.event(eventId)).set(data);
  return PATHS.event(eventId);
}

export async function readEvent(db, eventId) {
  const snap = await db.doc(PATHS.event(eventId)).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
}

export async function readAll(query) {
  const snap = await query.get();
  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

export async function makeSeats(db, eventId, rows, cols) {
  const batch = db.batch();
  const paths = [];
  for (let row = 1; row <= rows; row += 1) {
    for (let number = 1; number <= cols; number += 1) {
      const path = PATHS.seat(eventId, row, number);
      batch.set(db.doc(path), { row, number, sold: false });
      paths.push(path);
    }
  }
  batch.set(db.doc(PATHS.event(eventId)), { seatCount: rows * cols }, { merge: true });
  await batch.commit();
  return paths;
}

export async function markSold(db, eventId, row, number, ticketId) {
  const ref = db.doc(PATHS.seat(eventId, row, number));
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw new Error(`kohta ${ref.path} ei ole`);
    if (snap.get('sold')) throw new Error(`koht ${ref.path} on juba müüdud`);
    tx.update(ref, { sold: true, ticketId });
    return ref.path;
  });
}

export function allFreeSeats(db, { per = 50 } = {}) {
  return db.collectionGroup('seats').where('sold', '==', false).limit(per);
}

export function watchFreeSeats(db, eventId, { onChange, err = () => {} }) {
  return db.collection(PATHS.seats(eventId))
    .where('sold', '==', false)
    .onSnapshot((snap) => {
      onChange({
        free: snap.size,
        changes: snap.docChanges().map((change) => ({ kind: change.type, id: change.doc.id })),
      });
    }, err);
}
