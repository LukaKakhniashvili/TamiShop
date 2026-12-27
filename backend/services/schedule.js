// დროში შეზღუდული ჩანაწერები (ბანერი, კამპანია, პრომოკოდი, კომპლექტი): startsAt/endsAt, null = უვადო
const activeNow = (now = new Date()) => ({
  isActive: true,
  $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] }],
});

const isActiveNow = (doc, now = new Date()) =>
  Boolean(doc?.isActive) && (!doc.startsAt || doc.startsAt <= now) && (!doc.endsAt || doc.endsAt > now);

module.exports = { activeNow, isActiveNow };
