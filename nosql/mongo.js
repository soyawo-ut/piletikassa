export { readSettings, makeClient } from '../materials/settings.js';

export const RATIO_LIMIT = 3;

export const INDEXES = [
  { key: { startsAt: 1, _id: 1 }, name: 'startsAt_1__id_1' },
  { key: { name: 1 }, name: 'name_1' },
];

export const LIST_PROJECTION = { name: 1, startsAt: 1, price: 1, 'venue.name': 1, 'venue.city': 1 };

export const EVENT_SCHEMA = {
  bsonType: 'object',
  required: ['name', 'startsAt', 'price', 'seatCount', 'venue'],
  properties: {
    name: { bsonType: 'string', minLength: 1 },
    startsAt: { bsonType: 'date' },
    price: { bsonType: 'number', minimum: 0 },
    seatCount: { bsonType: ['int', 'long'], minimum: 1 },
    venue: {
      bsonType: 'object',
      required: ['name', 'city'],
      properties: {
        name: { bsonType: 'string', minLength: 1 },
        city: { bsonType: 'string', minLength: 1 },
      },
    },
  },
};

export async function makeIndexes(db) {
  const events = db.collection('events');
  await events.createIndexes(INDEXES);
  return events.listIndexes().toArray();
}

export async function makeCollectionWithSchema(db, name) {
  const options = {
    validator: { $jsonSchema: EVENT_SCHEMA },
    validationLevel: 'strict',
    validationAction: 'error',
  };
  try {
    await db.createCollection(name, options);
  } catch (error) {
    if (error.code !== 48) throw error;
    await db.command({ collMod: name, ...options });
  }
  const [info] = await db.listCollections({ name }).toArray();
  return {
    created: Boolean(info?.options?.validator),
    level: info?.options?.validationLevel,
    action: info?.options?.validationAction,
  };
}

export function safeEquals(value) {
  if (value !== null && typeof value === 'object') {
    throw new TypeError('Filtri väärtus peab olema skalaar, mitte objekt');
  }
  return value;
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function buildFilter({ search, priceFrom, priceTo } = {}) {
  const filter = {};
  if (search !== undefined && search !== '') {
    if (typeof search !== 'string') throw new TypeError('Otsing peab olema tekst');
    filter.name = { $regex: '^' + escapeRegex(search) };
  }
  if (priceFrom != null || priceTo != null) {
    filter.price = {};
    if (priceFrom != null) filter.price.$gte = Number(safeEquals(priceFrom));
    if (priceTo != null) filter.price.$lte = Number(safeEquals(priceTo));
  }
  return filter;
}

export async function list(db, { page = 1, per = 20, search, priceFrom, priceTo } = {}) {
  const filter = buildFilter({ search, priceFrom, priceTo });
  const events = db.collection('events');
  const [rows, total] = await Promise.all([
    events.find(filter, { projection: LIST_PROJECTION })
      .sort({ startsAt: 1, _id: 1 })
      .skip((page - 1) * per)
      .limit(per)
      .toArray(),
    events.countDocuments(filter),
  ]);
  return { rows, total, page, per };
}

function stagesOf(plan, out = []) {
  if (!plan) return out;
  if (plan.stage) out.push(plan.stage);
  if (plan.queryPlan) stagesOf(plan.queryPlan, out);
  if (plan.inputStage) stagesOf(plan.inputStage, out);
  for (const child of plan.inputStages ?? []) stagesOf(child, out);
  return out;
}

export function explainPlan(explanation) {
  const stages = stagesOf(explanation?.queryPlanner?.winningPlan);
  const stats = explanation?.executionStats;
  if (!stats) {
    return {
      gradable: false,
      ok: false,
      stages,
      warnings: ['executionStats puudub: vaadatud kirjete arvuta ei saa plaani hinnata'],
    };
  }
  const examined = stats.totalKeysExamined + stats.totalDocsExamined;
  const returned = stats.nReturned;
  const ratio = examined / Math.max(returned, 1);
  const warnings = [];
  if (stages.includes('COLLSCAN')) warnings.push('COLLSCAN: kogu kollektsioon loeti läbi');
  if (stages.includes('SORT')) warnings.push('SORT: järjestus tehti mälus, mitte indeksist');
  if (ratio >= RATIO_LIMIT) {
    warnings.push(`suhe ${ratio.toFixed(1)}: vaadati ${examined} kirjet ${returned} rea jaoks`);
  }
  return { gradable: true, ok: warnings.length === 0, stages, examined, returned, ratio, warnings };
}
