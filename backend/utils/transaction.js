const mongoose = require('mongoose');
const { httpError } = require('./helpers');

const OPTIONS = { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, readPreference: 'primary' };

/**
 * ყველაფერი ან არაფერი: fn(session) სრულად სრულდება ან ბაზაში კვალი არ რჩება. პარალელურად შეცვლილი ჩანაწერის გამო fn შეიძლება
 * თავიდან გაეშვას, ამიტომ დოკუმენტი შიგნით უნდა ჩაიტვირთოს და გარე მოქმედება (წერილი, აუდიტი) — გარეთ დარჩეს.
 * საჭიროა replica set: MongoDB Atlas ყოველთვის ასეთია, ლოკალურად — mongod --replSet rs0.
 */
const inTransaction = async (fn) => {
  const session = await mongoose.startSession();
  try {
    return await session.withTransaction(() => fn(session), OPTIONS);
  } catch (err) {
    if (err.code === 20 || /replica set member or mongos/.test(err.message)) {
      console.error('[db] ტრანზაქცია მიუწვდომელია: MongoDB უნდა მუშაობდეს replica set რეჟიმში');
      throw httpError(503, 'ბაზა დროებით მიუწვდომელია. სცადეთ მოგვიანებით.');
    }
    throw err;
  } finally {
    await session.endSession();
  }
};

module.exports = { inTransaction };
