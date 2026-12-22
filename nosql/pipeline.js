export const LIMITS = {
  document: '16 MB: üks dokument, ka iga etapi väljundis',
  stage: '100 MB mälu etapi kohta; üle selle ainult allowDiskUse-iga',
  result: 'kursor: tulemus tuleb partiidena, mitte ühe massiivina',
};

export function citySummary({ from, to } = {}) {
  const match = {};
  if (from || to) {
    match.startsAt = {};
    if (from) match.startsAt.$gte = from;
    if (to) match.startsAt.$lt = to;
  }
  return [
    { $match: match },
    { $group: { _id: '$venue.city', eventCount: { $sum: 1 }, avgPrice: { $avg: '$price' } } },
    { $sort: { eventCount: -1, _id: 1 } },
    { $project: { _id: 0, city: '$_id', eventCount: 1, avgPrice: { $round: ['$avgPrice', 2] } } },
  ];
}

export function orderSummary() {
  return [
    { $lookup: { from: 'tickets', localField: '_id', foreignField: 'eventId', as: 'tickets' } },
    { $addFields: { sold: { $size: '$tickets' } } },
    {
      $project: {
        _id: 1,
        name: 1,
        seatCount: 1,
        sold: 1,
        free: { $subtract: ['$seatCount', '$sold'] },
      },
    },
  ];
}

export function adviseSummary({ timesPerDay, accuracyNeed }) {
  if (accuracyNeed === 'instant' && timesPerDay >= 100) return 'counter in document';
  return 'pipeline';
}

export const BAD_ORDER = [
  { $group: { _id: '$venue.city', eventCount: { $sum: 1 } } },
  { $match: { _id: 'Tartu' } },
];

export const GOOD_ORDER = [
  { $match: { 'venue.city': 'Tartu' } },
  { $group: { _id: '$venue.city', eventCount: { $sum: 1 } } },
];

export function stageNames(pipeline) {
  return pipeline.map((stage) => Object.keys(stage)[0]);
}

export function filterIsFirst(pipeline) {
  const names = stageNames(pipeline);
  const at = names.indexOf('$match');
  if (at === -1) return { ok: true, reason: 'filtrit ei ole: kontrollida pole midagi' };
  if (at === 0) return { ok: true, reason: '$match on 1. etapp' };
  return {
    ok: false,
    reason: `$match on ${at + 1}. etapp: ${at} etappi enne teda töötlevad kõik dokumendid`,
  };
}

export async function aggregateAsStream(db, pipeline, onRow, { collection = 'events' } = {}) {
  let rows = 0;
  for await (const document of db.collection(collection).aggregate(pipeline)) {
    await onRow(document);
    rows += 1;
  }
  return rows;
}
