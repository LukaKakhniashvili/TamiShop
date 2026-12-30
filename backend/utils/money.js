/*
 * თანხები გამოთვლისას მთელ თეთრებშია: 0.1 + 0.2 ტიპის ცდომილება ჯამში ვერ მოხვდება. ბაზაში და API-ში ლარი რჩება (2 ათწილადი).
 * დამრგვალება: ნახევარი თეთრი მაღლა.
 */
const toMinor = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.round((n + Math.sign(n) * Number.EPSILON) * 100) : 0;
};
const fromMinor = (minor) => Math.round(minor) / 100;
/** ჯამი ლარებში */
const sumMoney = (values) => fromMinor(values.reduce((s, v) => s + toMinor(v), 0));
const lineTotal = (price, quantity) => fromMinor(toMinor(price) * quantity);
const isMoney = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;

/** total თეთრების განაწილება წონების მიხედვით; ნაშთი უდიდეს წილებს ხვდება, ჯამი ზუსტად total-ია */
const allocate = (total, weights) => {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum || !total) return weights.map(() => 0);
  const raw = weights.map((w) => (total * w) / sum);
  const result = raw.map(Math.floor);
  let left = total - result.reduce((a, b) => a + b, 0);
  const byRemainder = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of byRemainder) {
    if (!left) break;
    result[i] += 1;
    left -= 1;
  }
  return result;
};

module.exports = { toMinor, fromMinor, sumMoney, lineTotal, isMoney, allocate };
