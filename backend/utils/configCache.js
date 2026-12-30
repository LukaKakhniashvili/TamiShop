/*
 * იშვიათად ცვალებადი კონფიგურაციის ქეში (მიწოდება, გადახდის მეთოდები, პარამეტრები). მოდელში ჩაწერა ქეშს იმავე პროცესში მაშინვე
 * ანულებს; სხვა პროცესი ცვლილებას TTL-ის გასვლისას ხედავს. აბრუნებს გაყინულ მონაცემს — გამოსაყენებელია მხოლოდ კითხვისთვის.
 */
const TTL_MS = 15 * 1000;
const entries = new Map(); // სახელი → { at, value: Promise }

const cached = (name, load) => async () => {
  const entry = entries.get(name);
  if (entry && Date.now() - entry.at < TTL_MS) return entry.value;
  const fresh = { at: Date.now(), value: load() };
  entries.set(name, fresh);
  fresh.value.catch(() => entries.get(name) === fresh && entries.delete(name));
  return fresh.value;
};
const invalidate = (...names) => (names.length ? names.forEach((n) => entries.delete(n)) : entries.clear());

/** სქემას ემატება: ნებისმიერი ჩაწერის შემდეგ ქეში უქმდება */
const invalidates = (schema, ...names) => {
  const clear = () => invalidate(...names);
  schema.post('save', clear);
  schema.post('insertMany', clear);
  schema.post('deleteOne', { document: true, query: false }, clear);
  schema.post(['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndDelete', 'deleteOne', 'deleteMany', 'replaceOne'], clear);
};

module.exports = { cached, invalidate, invalidates };
