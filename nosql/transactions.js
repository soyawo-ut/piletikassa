const SOLD = 'koht on müüdud';
const MISSING = 'kohta ei ole';

export async function buyWRONG(db, { eventId, row, number, userId }) {
  const event = await db.collection('events').findOne({ _id: eventId });
  const seat = event?.seats.find((s) => s.row === row && s.number === number);
  if (!seat) return { ok: false, reason: MISSING };
  if (seat.sold) return { ok: false, reason: SOLD };
  await db.collection('events').updateOne(
    { _id: eventId },
    { $set: { 'seats.$[s].sold': true, 'seats.$[s].userId': userId }, $inc: { soldTotal: 1 } },
    { arrayFilters: [{ 's.row': row, 's.number': number }] },
  );
  return { ok: true };
}

const seatFilter = (eventId, row, number) => ({
  _id: eventId,
  seats: { $elemMatch: { row, number, sold: false } },
});

const sell = (userId) => ({
  $set: { 'seats.$.sold': true, 'seats.$.userId': userId },
  $inc: { soldTotal: 1 },
});

export async function buySeat(db, { eventId, row, number, userId }) {
  const events = db.collection('events');
  const result = await events.updateOne(seatFilter(eventId, row, number), sell(userId));
  if (result.modifiedCount === 1) return { ok: true };
  const exists = await events.countDocuments(
    { _id: eventId, seats: { $elemMatch: { row, number } } },
    { limit: 1 },
  );
  return { ok: false, reason: exists ? SOLD : MISSING };
}

class SeatTaken extends Error {
  constructor(seat) {
    super(`koht ${seat.row}-${seat.number} on müüdud`);
    this.seat = seat;
  }
}

export async function buyInTwoPlaces(client, db, { eventId, seats, userId }) {
  const session = client.startSession();
  try {
    let orderId = null;
    await session.withTransaction(async () => {
      for (const seat of seats) {
        const result = await db.collection('events').updateOne(
          seatFilter(eventId, seat.row, seat.number),
          sell(userId),
          { session },
        );
        if (result.modifiedCount !== 1) throw new SeatTaken(seat);
      }
      const order = await db.collection('orders').insertOne(
        { eventId, userId, seats, createdAt: new Date() },
        { session },
      );
      orderId = order.insertedId;
    });
    return { ok: true, orderId };
  } catch (error) {
    if (error instanceof SeatTaken) return { ok: false, reason: error.message };
    throw error;
  } finally {
    await session.endSession();
  }
}

export async function batchUpdate(db, items, { ordered = true } = {}) {
  const result = await db.collection('events').bulkWrite(
    items.map(({ id, set }) => ({ updateOne: { filter: { _id: id }, update: { $set: set } } })),
    { ordered },
  );
  return {
    match: result.matchedCount,
    modified: result.modifiedCount,
    errors: result.hasWriteErrors() ? result.getWriteErrorCount() : 0,
  };
}

export const BATCH_VS_TX = {
  batch: {
    atomicity: 'iga kirje eraldi, pakk tervikuna mitte',
    rollback: 'EI OLE',
    isolation: 'teised näevad poolikut pakki kohe',
    requires: 'töötab ka üksiku mongod peal',
    cost: 'üks võrgureis, lukke ei hoita',
    onError: 'ordered peatub vea kohal, unordered jätkab; tehtu jääb alles',
  },
  transaction: {
    atomicity: 'kõik või mitte midagi, ka mitme dokumendi ja kollektsiooni peal',
    rollback: 'ON: viskamine withTransaction-i sees veeretab kõik tagasi',
    isolation: 'teised näevad tulemust alles pärast commit-i',
    requires: 'replikatsioonikomplekt või mongos',
    cost: 'hoiab lukke ja vanu versioone, vaikimisi ajapiir 60 s',
    onError: 'TransientTransactionError korratakse, muu viga tühistab kõik',
  },
};

export const CAP = {
  C: 'kooskõla: iga lugemine näeb viimast kinnitatud kirjutust või saab vea',
  A: 'käideldavus: iga töötav sõlm vastab, isegi kui vastus on vana',
  P: 'jaotustaluvus EI OLE valik: võrk läheb ise katki, valida saab ainult C ja A vahel',
};

const DECISION_FIELDS = new Set(['free seats', 'seat sold', 'balance', 'stock']);

export function allowsEventual({ what, lagOk }) {
  if (DECISION_FIELDS.has(what)) {
    return {
      allows: false,
      reason: `${what}: selle pealt tehakse OTSUS (kas müüa), vana väärtus müüb sama koha kaks korda`,
    };
  }
  return {
    allows: Boolean(lagOk),
    reason: lagOk
      ? `${what}: näidatakse, mitte ei otsustata; mõne sekundi vanune arv ei tee kahju`
      : `${what}: viivitust ei lubata`,
  };
}
