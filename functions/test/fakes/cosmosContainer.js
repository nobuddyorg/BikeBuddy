'use strict';

// In-memory Container subset: partitions, patches, ETags, conflicts, no cross-partition query.

const cosmosError = (code, message) => Object.assign(new Error(message), { code });
const clone = (value) => (value === undefined ? undefined : structuredClone(value));

function applyPatch(document, { op, path, value }) {
  const [field, position] = path.slice(1).split('/');
  if (op === 'add' && position === '-') {
    if (!Array.isArray(document[field])) throw cosmosError(400, `${path} is not an array`);
    document[field].push(value);
    return;
  }
  if (!['add', 'set', 'replace'].includes(op) || position !== undefined) {
    throw new Error(`fake Cosmos: unsupported patch ${op} ${path}`);
  }
  document[field] = value;
}

// SELECT VALUE COUNT(1) FROM c WHERE ... | SELECT [TOP n] <* | c.a, ARRAY_LENGTH(c.b) AS n, ARRAY(SELECT VALUE i.x FROM i IN c.b) AS n,
//   ARRAY(SELECT i.x, i.y FROM i IN c.b) AS n, ARRAY(SELECT VALUE t FROM d IN c.b JOIN t IN d.x) AS n, ...> FROM c
// [WHERE c.x = @x [AND c.y < @y | AND IS_DEFINED(c.y) | AND ARRAY_LENGTH(c.b) > 0 | AND ARRAY_CONTAINS(@ids, c.id) ...]]
// [ORDER BY c.y [ASC|DESC]] [OFFSET @offset LIMIT @limit]
const VALUES_OF_ITEMS = String.raw`ARRAY\(SELECT VALUE i\.\w+ FROM i IN c\.\w+\) AS \w+`;
const PARTS_OF_ITEMS = String.raw`ARRAY\(SELECT i\.\w+(?:, i\.\w+)* FROM i IN c\.\w+\) AS \w+`;
const LISTS_OF_ITEMS = String.raw`ARRAY\(SELECT VALUE t FROM d IN c\.\w+ JOIN t IN d\.\w+\) AS \w+`;
const FIELD = String.raw`(?:c\.\w+|ARRAY_LENGTH\(c\.\w+\) AS \w+|${VALUES_OF_ITEMS}|${PARTS_OF_ITEMS}|${LISTS_OF_ITEMS})`;
const QUERY_PATTERN = new RegExp(
  String.raw`^SELECT (?:TOP (?<top>\d+) )?(?<fields>\*|VALUE COUNT\(1\)|${FIELD}(?:, ${FIELD})*) FROM c(?: WHERE (?<where>.+?))?` +
    String.raw`(?: ORDER BY c\.(?<orderBy>\w+)(?: (?<direction>ASC|DESC))?)?` +
    String.raw`(?: OFFSET (?<offset>@\w+) LIMIT (?<limit>@\w+))?$`,
);

function conditionOf(condition, valueOf) {
  const defined = /^IS_DEFINED\(c\.(\w+)\)$/.exec(condition);
  if (defined) return (document) => defined[1] in document;
  const filled = /^ARRAY_LENGTH\(c\.(\w+)\) > 0$/.exec(condition);
  if (filled) return (document) => document[filled[1]]?.length > 0;
  const contains = /^ARRAY_CONTAINS\((@\w+), c\.(\w+)\)$/.exec(condition);
  if (contains) return (document) => valueOf(contains[1]).includes(document[contains[2]]);
  const below = /^c\.(\w+) < (@\w+)$/.exec(condition);
  if (below) return (document) => document[below[1]] < valueOf(below[2]);
  const [, field, parameter] = /^c\.(\w+) = (@\w+)$/.exec(condition);
  return (document) => document[field] === valueOf(parameter);
}

// Cosmos leaves a projected property out when its value is undefined.
function projectionOf(field) {
  const length = /^ARRAY_LENGTH\(c\.(\w+)\) AS (\w+)$/.exec(field);
  if (length) {
    const [, source, alias] = length;
    return (document) =>
      Array.isArray(document[source]) ? [[alias, document[source].length]] : [];
  }
  const values = /^ARRAY\(SELECT VALUE i\.(\w+) FROM i IN c\.(\w+)\) AS (\w+)$/.exec(field);
  if (values) {
    const [, property, source, alias] = values;
    return (document) => [
      [
        alias,
        (document[source] ?? [])
          .map((item) => item[property])
          .filter((value) => value !== undefined),
      ],
    ];
  }
  const parts = /^ARRAY\(SELECT (i\..+) FROM i IN c\.(\w+)\) AS (\w+)$/.exec(field);
  if (parts) {
    const [, columns, source, alias] = parts;
    const names = columns.split(', ').map((column) => column.slice(2));
    const partOf = (item) =>
      Object.fromEntries(names.filter((name) => name in item).map((name) => [name, item[name]]));
    return (document) => [[alias, (document[source] ?? []).map(partOf)]];
  }
  const lists = /^ARRAY\(SELECT VALUE t FROM d IN c\.(\w+) JOIN t IN d\.(\w+)\) AS (\w+)$/.exec(
    field,
  );
  if (lists) {
    const [, source, property, alias] = lists;
    return (document) => [
      [alias, (document[source] ?? []).flatMap((item) => item[property] ?? [])],
    ];
  }
  const name = field.slice(2);
  return (document) => (name in document ? [[name, document[name]]] : []);
}

function runQuery(documents, { query, parameters = [] }) {
  const match = QUERY_PATTERN.exec(query.replace(/\s+/g, ' ').trim());
  if (!match) throw new Error(`fake Cosmos: unsupported query ${query}`);
  const { top, fields, where, orderBy, direction, offset, limit } = match.groups;
  const valueOf = (name) => parameters.find((parameter) => parameter.name === name).value;
  const conditions = (where ? where.split(' AND ') : []).map((condition) =>
    conditionOf(condition, valueOf),
  );
  const selected = documents.filter((document) => conditions.every((matches) => matches(document)));
  if (orderBy) {
    const sign = direction === 'DESC' ? -1 : 1;
    selected.sort((left, right) => (left[orderBy] > right[orderBy] ? sign : -sign));
  }
  if (offset) {
    if (!orderBy) throw new Error('fake Cosmos: OFFSET without ORDER BY pages unpredictably');
    selected.splice(0, valueOf(offset));
    selected.splice(valueOf(limit));
  }
  if (fields === 'VALUE COUNT(1)') return [selected.length];
  if (top) selected.splice(Number(top));
  if (fields === '*') return selected;
  const projections = fields.split(/, (?=c\.|ARRAY)/).map(projectionOf);
  return selected.map((document) =>
    Object.fromEntries(projections.flatMap((project) => project(document))),
  );
}

function createFakeContainer({ partitionKeyPath, documents = [], listable = false }) {
  const stored = new Map();
  const failures = [];
  const hooks = [];
  const calls = [];
  let etagCounter = 0;

  const keyOf = (id, partitionKey) => JSON.stringify([partitionKey, id]);
  const put = (document) => {
    const saved = { ...clone(document), _etag: `"etag-${++etagCounter}"`, _ts: etagCounter };
    stored.set(keyOf(saved.id, saved[partitionKeyPath]), saved);
    return clone(saved);
  };
  documents.forEach(put);

  async function perform(operation, details, action) {
    calls.push({ operation, ...details });
    const hook = hooks.findIndex((entry) => entry.operation === operation);
    if (hook !== -1) await hooks.splice(hook, 1)[0].callback();
    const failure = failures.find((entry) => entry.operation === operation && entry.times > 0);
    if (failure) {
      failure.times -= 1;
      throw failure.error;
    }
    return action();
  }

  const item = (id, partitionKey) => {
    const key = keyOf(id, partitionKey);
    const existing = () => {
      if (!stored.has(key)) throw cosmosError(404, 'Entity with the specified id does not exist');
      return stored.get(key);
    };
    return {
      read: () =>
        perform('read', { id, partitionKey }, () => ({ resource: clone(stored.get(key)) })),
      patch: (operations, options) =>
        perform('patch', { id, partitionKey, operations, options }, () => {
          const document = clone(existing());
          const condition = options?.accessCondition;
          if (condition && document._etag !== condition.condition) {
            throw cosmosError(412, 'Precondition failed');
          }
          operations.forEach((operation) => applyPatch(document, operation));
          return { resource: put(document) };
        }),
      replace: (document, options) =>
        perform('replace', { id, partitionKey, options }, () => {
          const condition = options?.accessCondition;
          if (condition && existing()._etag !== condition.condition) {
            throw cosmosError(412, 'Precondition failed');
          }
          existing();
          if (document[partitionKeyPath] !== partitionKey) {
            throw cosmosError(400, 'Partition key of the document does not match the item');
          }
          return { resource: put(document) };
        }),
      delete: () =>
        perform('delete', { id, partitionKey }, () => {
          existing();
          stored.delete(key);
          return {};
        }),
    };
  };

  const items = {
    create: (document) =>
      perform('create', { id: document.id, partitionKey: document[partitionKeyPath] }, () => {
        if (stored.has(keyOf(document.id, document[partitionKeyPath]))) {
          throw cosmosError(409, 'Entity with the specified id already exists');
        }
        return { resource: put(document) };
      }),
    upsert: (document) =>
      perform('upsert', { id: document.id, partitionKey: document[partitionKeyPath] }, () => ({
        resource: put(document),
      })),
    query: (spec, options) => ({
      fetchAll: () =>
        perform('query', { spec, options }, () => {
          if (options?.partitionKey === undefined) {
            if (!listable) throw new Error('fake Cosmos: cross-partition query in a request path');
            return { resources: clone(runQuery([...stored.values()], { query: spec })) };
          }
          const partition = [...stored.values()].filter(
            (document) => document[partitionKeyPath] === options.partitionKey,
          );
          return { resources: clone(runQuery(partition, spec)) };
        }),
    }),
  };

  return {
    item,
    items,
    // Test-side access, never used by the code under test.
    calls,
    stored: (id, partitionKey) => clone(stored.get(keyOf(id, partitionKey))),
    all: () => [...stored.values()].map(clone),
    seed: put,
    failOn: (operation, { error, times = 1 }) => failures.push({ operation, error, times }),
    beforeNext: (operation, callback) => hooks.push({ operation, callback }),
  };
}

const fakeToursContainer = (documents = []) =>
  createFakeContainer({ partitionKeyPath: 'userId', documents });
// The only container that may be listed whole (db.listUsers).
const fakeUsersContainer = (documents = []) =>
  createFakeContainer({ partitionKeyPath: 'id', documents, listable: true });
const fakeTracksContainer = (documents = []) =>
  createFakeContainer({ partitionKeyPath: 'userId', documents });
const fakePlansContainer = (documents = []) =>
  createFakeContainer({ partitionKeyPath: 'userId', documents });
const fakeCollectionsContainer = (documents = []) =>
  createFakeContainer({ partitionKeyPath: 'userId', documents });
const fakeCollectionRoutesContainer = (documents = []) =>
  createFakeContainer({ partitionKeyPath: 'userId', documents });

module.exports = {
  fakeToursContainer,
  fakeUsersContainer,
  fakeTracksContainer,
  fakePlansContainer,
  fakeCollectionsContainer,
  fakeCollectionRoutesContainer,
  cosmosError,
};
