// ინდექსების წინასწარი შემოწმება: მხოლოდ კითხულობს (listIndexes, aggregate, count) — არაფერს ქმნის და არ ცვლის.
const label = (keys) => Object.entries(keys).map(([k, v]) => `${k}_${v}`).join('_');
/** ის, რითაც MongoDB ინდექსებს ერთმანეთისგან არჩევს */
const signature = (keys, o = {}) => JSON.stringify([Object.entries(keys), Boolean(o.unique), Boolean(o.sparse), o.partialFilterExpression || null, o.collation || null]);
const ttl = (o = {}) => o.expireAfterSeconds ?? null;
const isText = (keys) => Object.values(keys).includes('text');

const listIndexes = (Model) =>
  Model.collection.listIndexes().toArray().catch((err) => {
    if (err.codeName === 'NamespaceNotFound') return [];
    throw err;
  });

/** ზუსტად ის დოკუმენტები, რომლებსაც ინდექსი მოიცავს */
const coveredBy = (keys, o) => {
  if (o.partialFilterExpression) return o.partialFilterExpression;
  return o.sparse ? { $or: Object.keys(keys).map((k) => ({ [k]: { $exists: true } })) } : {};
};
/** უნიკალურობის დამრღვევი ჩანაწერები. არარსებული ველი MongoDB-სთვის null-ია */
const findDuplicates = async (Model, keys, options) => {
  const id = Object.fromEntries(Object.keys(keys).map((k, i) => [`k${i}`, { $ifNull: [`$${k}`, null] }]));
  const [result] = await Model.collection
    .aggregate([{ $match: coveredBy(keys, options) }, { $group: { _id: id, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $group: { _id: null, values: { $sum: 1 }, documents: { $sum: '$n' } } }])
    .toArray();
  return result || null;
};

/**
 * problems — ინდექსი ვერ შეიქმნება; missing — ჯერ არ არსებობს (შეიქმნება);
 * notes — სხვა სტრუქტურის ძველი ჩანაწერები: უცვლელი რჩება, მაგრამ ახალი კოდი ვერ გამოიყენებს
 */
const checkIndexes = async (models) => {
  const report = { problems: [], missing: [], notes: [] };
  for (const Model of models) {
    const name = Model.collection.name;
    const existing = await listIndexes(Model);
    const declared = Model.schema.indexes();
    for (const [keys, options] of declared) {
      const indexName = options.name || label(keys);
      const wanted = signature(keys, options);
      const sameName = existing.find((i) => i.name === indexName);
      const twin = existing.find((i) => i.name !== indexName && signature(i.key, i) === wanted);
      if (sameName) {
        const differs = isText(keys) ? !sameName.textIndexVersion : signature(sameName.key, sameName) !== wanted || ttl(sameName) !== ttl(options);
        if (differs) report.problems.push(`${name}: ინდექსი „${indexName}" სხვა პარამეტრებით უკვე არსებობს`);
        continue;
      }
      if (twin) {
        report.problems.push(`${name}: ინდექსი „${indexName}" სხვა სახელით უკვე არსებობს: „${twin.name}"`);
        continue;
      }
      report.missing.push(`${name}.${indexName}`);
      const duplicates = options.unique ? await findDuplicates(Model, keys, options) : null;
      if (duplicates) report.problems.push(`${name}: უნიკალური ინდექსი „${indexName}" ვერ შეიქმნება - ${duplicates.documents} ჩანაწერში ${duplicates.values} მნიშვნელობა მეორდება`);
    }

    const required = Model.schema.requiredPaths().filter((p) => Model.schema.path(p).options.required === true && Model.schema.path(p).defaultValue === undefined);
    if (!required.length) continue;
    const legacy = { $or: required.map((p) => ({ [p]: null })) };
    const count = await Model.collection.countDocuments(legacy);
    if (!count) continue;
    report.notes.push(`${name}: ${count} ძველი სტრუქტურის ჩანაწერი უცვლელი რჩება`);
    // ბაზაში არსებული ვადიანი ინდექსიც ითვლება, თუნდაც სქემაში აღარ იყოს
    const expiring = new Map([...declared, ...existing.map((i) => [i.key, i])].filter(([, o]) => ttl(o) !== null && !o.partialFilterExpression).map(([keys, o]) => [label(keys), [keys, o]]));
    for (const [keys, options] of expiring.values()) {
      const [field] = Object.keys(keys);
      const [oldest] = await Model.collection.find({ $and: [legacy, { [field]: { $type: 'date' } }] }, { projection: { [field]: 1 } }).sort({ [field]: 1 }).limit(1).toArray();
      if (oldest) report.notes.push(`${name}: ინდექსი „${options.name || label(keys)}" ამ ძველ ჩანაწერებს ვადის გასვლისას წაშლის, პირველს - ${new Date(oldest[field].getTime() + ttl(options) * 1000).toISOString().slice(0, 10)}`);
    }
  }
  return report;
};

module.exports = { checkIndexes };
