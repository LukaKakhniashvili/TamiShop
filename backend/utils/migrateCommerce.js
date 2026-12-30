// კომერციის რელიზის საწყისი კონფიგურაცია: docs/commerce-core-release.md
//
//   npm run migrate:commerce                                      — სრული ანგარიში (არაფერი იწერება); იგივეა --dry-run
//   npm run migrate:commerce -- --apply --confirm-db=<ბაზა>       — შესრულება
//   npm run migrate:commerce -- --verify                          — შედეგის შემოწმება (არაფერი იწერება)
//   --with-transactions   უკვე გადახდილ შეკვეთებს გადახდის ჩანაწერი მათივე მონაცემით (origin: migration).
//                         ამის გარეშე ჩანაწერი პირველივე დაბრუნებისას იქმნება
//
// ივსება მხოლოდ ცარიელი კოლექციები: ლოკაციები, მიწოდების და გადახდის მეთოდები, გვერდები, კითხვები, დაბრუნების მიზეზები.
// საიტი მიგრაციის შემდეგ იგივეს აჩვენებს, რასაც მანამდე. არსებული შეკვეთა, პროდუქტი, კატეგორია, მომხმარებელი და
// პარამეტრები უცვლელია. სრულდება ერთ ტრანზაქციად; ხელახალი ან პარალელური გაშვება დუბლიკატს არ ქმნის.
require('dotenv').config();
const crypto = require('crypto');
const os = require('os');
const mongoose = require('mongoose');
const DeliveryMethod = require('../models/DeliveryMethod');
const FaqItem = require('../models/FaqItem');
const ImportBatch = require('../models/ImportBatch');
const Location = require('../models/Location');
const Order = require('../models/Order');
const Page = require('../models/Page');
const PaymentMethod = require('../models/PaymentMethod');
const PaymentTransaction = require('../models/PaymentTransaction');
const ReturnReason = require('../models/ReturnReason');
const StaffAudit = require('../models/StaffAudit');
const StoreSettings = require('../models/StoreSettings');
const { DELIVERY_METHODS, GEORGIAN_CITIES, PAYMENT_METHODS } = require('../constants/checkout');
const { TITLES } = require('../services/pages');
const { legacy } = require('../services/paymentMethods');
const { ensureTransaction } = require('../services/refunds');
const { cleanHtml } = require('./sanitize');
const { confirmWriteTarget } = require('./dbTarget');
const { checkIndexes } = require('./indexPreflight');
const { inTransaction } = require('./transaction');

const AUTHORIZED_DB = 'tamishop_dev';
const NEW_MODELS = [Location, DeliveryMethod, PaymentMethod, Page, Page.PageRevision, FaqItem, ReturnReason, PaymentTransaction, ...['PickupLocation', 'PaymentEvent', 'Refund', 'ReturnRequest', 'NotificationEvent', 'Notification', 'NotificationDelivery', 'NotificationTemplate', 'Homepage', 'EmailChange'].map((m) => require(`../models/${m}`))];
/** არსებული კოლექციები, რომლებსაც ამ რელიზში სქემა შეეცვალა: მიგრაცია არ ეხება, ინდექსები კი მოწმდება */
const CHANGED_MODELS = [Order, StoreSettings, ...['Image', 'PromoCode', 'User'].map((m) => require(`../models/${m}`))];
/** შინაარსიდან მიღებული ID: იგივე ჩანაწერი მეორედ ვერ ჩაიწერება */
const stableId = (...parts) => new mongoose.Types.ObjectId(crypto.createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 24));

const REGIONS = [
  ['tbilisi-region', 'თბილისი', 'Tbilisi', 'Tbilisi'],
  ['adjara', 'აჭარა', 'Adjara', 'Batumi Kobuleti Khulo Keda Shuakhevi'],
  ['guria', 'გურია', 'Guria', 'Ozurgeti Lanchkhuti Chokhatauri'],
  ['imereti', 'იმერეთი', 'Imereti', 'Kutaisi Samtredia Zestaponi Chiatura Tskaltubo Tkibuli Khoni Sachkhere Terjola Vani Baghdati Kharagauli'],
  ['kakheti', 'კახეთი', 'Kakheti', 'Telavi Sagarejo Gurjaani Kvareli Akhmeta Dedoplistskaro Lagodekhi Tsnori Sighnaghi'],
  ['mtskheta-mtianeti', 'მცხეთა-მთიანეთი', 'Mtskheta-Mtianeti', 'Mtskheta Dusheti Tianeti Stepantsminda'],
  ['racha-lechkhumi-kvemo-svaneti', 'რაჭა-ლეჩხუმი და ქვემო სვანეთი', 'Racha-Lechkhumi and Kvemo Svaneti', 'Oni Ambrolauri Tsageri Lentekhi'],
  ['samegrelo-zemo-svaneti', 'სამეგრელო-ზემო სვანეთი', 'Samegrelo-Zemo Svaneti', 'Zugdidi Poti Senaki Tsalenjikha Abasha Martvili Khobi Jvari Mestia'],
  ['samtskhe-javakheti', 'სამცხე-ჯავახეთი', 'Samtskhe-Javakheti', 'Akhaltsikhe Borjomi Akhalkalaki Ninotsminda Vale Adigeni Aspindza'],
  ['kvemo-kartli', 'ქვემო ქართლი', 'Kvemo Kartli', 'Rustavi Marneuli Gardabani Bolnisi Tsalka Tetritskaro Dmanisi'],
  ['shida-kartli', 'შიდა ქართლი', 'Shida Kartli', 'Gori Khashuri Kaspi Kareli'],
].map(([code, name, nameEn, cities]) => ({ code, name, nameEn, cities: cities.split(' ') }));

const buildLocations = () => {
  const country = { _id: stableId('location', 'ge'), code: 'ge', type: 'country', name: 'საქართველო', nameEn: 'Georgia', parent: null, order: 0 };
  const regions = REGIONS.map((r, order) => ({ _id: stableId('location', r.code), code: r.code, type: 'region', name: r.name, nameEn: r.nameEn, parent: country._id, order }));
  const cities = GEORGIAN_CITIES.map((c, order) => {
    const region = REGIONS.findIndex((r) => r.cities.includes(c.latin));
    if (region < 0) throw new Error(`ქალაქს რეგიონი არ აქვს: ${c.name}`);
    const code = c.latin.toLowerCase();
    return { _id: stableId('location', code), code, type: 'city', name: c.name, nameEn: c.latin, parent: regions[region]._id, order };
  });
  return [country, ...regions, ...cities];
};

const PLACEHOLDER = ['<p><strong>[დროებითი ტექსტი - შესავსებია]</strong></p><p>ეს გვერდი ჯერ არ არის შევსებული. გამოქვეყნებამდე ჩაწერეთ მაღაზიის მიერ დამტკიცებული ტექსტი.</p>', '<p><strong>[Placeholder text - to be completed]</strong></p><p>This page has not been written yet. Enter the text approved by the store before publishing.</p>'];
const REASONS = [
  ['დაზიანებული ან წუნდებული', 'Damaged or defective', false],
  ['მივიღე სხვა ნივთი', 'Wrong item received', false],
  ['აღწერას არ შეესაბამება', 'Not as described', true],
  ['ზომა ან მოდელი არ მოერგო', 'Size or model does not fit', false],
  ['სხვა მიზეზი', 'Other reason', true],
];

const plan = async ({ transactions = false, session = null } = {}) => {
  const settings = await StoreSettings.findOne({ key: 'store' }).session(session).lean();
  const has = async (Model) => Boolean(await Model.exists({}).session(session));
  const steps = [];
  const step = async (name, Model, docs, notes = []) => steps.push({ name, Model, exists: await has(Model), docs, notes });

  await step('ლოკაციები', Location, buildLocations());

  const methods = settings?.deliveryMethods?.length ? settings.deliveryMethods : Object.values(DELIVERY_METHODS);
  await step('მიწოდების მეთოდები', DeliveryMethod, methods.map((m, order) => ({
    _id: stableId('delivery', m.id), code: m.id, type: 'delivery', name: m.label, nameEn: m.labelEn || '', description: m.coverage || '', descriptionEn: m.coverageEn || '',
    fee: m.cost || 0, freeFrom: m.freeFrom ?? null, minTime: m.minDays ?? 1, maxTime: m.maxDays ?? 1, timeUnit: 'business_days', order, isActive: m.isActive !== false,
  })), methods.filter((m) => m.estimate).map((m) => `„${m.label}": ვადის ტექსტი „${m.estimate}" ახლა რიცხვებიდან აიწყობა: ${m.minDays}-${m.maxDays} სამუშაო დღე`));

  await step('გადახდის მეთოდები', PaymentMethod, Object.values(PAYMENT_METHODS).map((d, order) => {
    const current = legacy().find((m) => m.code === d.id);
    return { _id: stableId('payment', d.id), code: d.id, name: d.label, description: d.description, banks: current?.banks || [], order, isActive: Boolean(current) };
  }), ['საბანკო გადარიცხვა გამორთულია, სანამ რეკვიზიტებს არ შეავსებთ']);

  const now = new Date();
  const pages = StoreSettings.PAGES.map((slug, order) => {
    const [content, contentEn] = [cleanHtml(settings?.pages?.[slug] || ''), cleanHtml(settings?.pages?.[`${slug}En`] || '')];
    const text = { title: TITLES[slug][0], titleEn: TITLES[slug][1], content: content || PLACEHOLDER[0], contentEn: content ? contentEn : PLACEHOLDER[1] };
    return {
      _id: stableId('page', slug), slug, draft: text, order, inFooter: true, inHeader: false, checkoutAcknowledgement: ['terms', 'privacy'].includes(slug), createdBy: { name: 'მიგრაცია' },
      ...(content ? { status: 'published', published: text, version: 1, hasChanges: false, publishedAt: now } : { status: 'draft', hasChanges: true }),
    };
  });
  const drafts = pages.filter((p) => p.status === 'draft').map((p) => p.slug);
  await step('გვერდები', Page, pages, drafts.length ? [`ტექსტი არ აქვს, ამიტომ მხოლოდ მონახაზია და საიტზე არ ჩანს: ${drafts.join(', ')}`] : []);

  await step('კითხვები', FaqItem, (settings?.faq || []).filter((f) => f.question && f.answer).map((f, order) => ({ _id: stableId('faq', f.question, order), question: f.question, questionEn: f.questionEn || '', answer: f.answer, answerEn: f.answerEn || '', order })));
  await step('დაბრუნების მიზეზები', ReturnReason, REASONS.map(([name, nameEn, requiresComment], order) => ({ _id: stableId('reason', name), name, nameEn, requiresComment, order })), ['მოდული „დაბრუნებები" გამორთული რჩება, სანამ პარამეტრებში არ ჩართავთ']);

  const blockers = [];
  for (const s of steps.filter((x) => !x.exists)) {
    for (const doc of s.docs) {
      const err = await new s.Model(doc).validate().then(() => null, (e) => e);
      if (err) blockers.push(`${s.name} „${doc.name || doc.slug || doc.question}": ${Object.values(err.errors)[0].message}`);
    }
    const codes = s.docs.map((d) => d.code || d.slug || String(d._id));
    if (new Set(codes).size !== codes.length) blockers.push(`${s.name}: კოდი მეორდება`);
  }
  // ტრანზაქციაში ინდექსების სია არ იკითხება; იქამდე უკვე შემოწმებულია
  const indexes = session ? { problems: [], missing: [], notes: [] } : await checkIndexes([...NEW_MODELS, ...CHANGED_MODELS]);
  blockers.push(...indexes.problems);
  const paid = transactions ? (await Order.find({ 'payment.status': 'paid' }).session(session).select('_id').lean()).map((o) => o._id) : [];
  const covered = new Set((await PaymentTransaction.distinct('order', { order: { $in: paid } }).session(session)).map(String));
  const orders = paid.filter((id) => !covered.has(String(id)));
  const [orderCount, imports] = await Promise.all([Order.countDocuments().session(session), ImportBatch.countDocuments({ status: 'completed' }).session(session)]);
  return { steps, blockers, indexes, transactions, orders, orderCount, imports, writes: steps.filter((s) => !s.exists).reduce((n, s) => n + s.docs.length, 0) + orders.length };
};

const print = (r, log = console.log) => {
  for (const s of r.steps) {
    log(`${s.name}: ${s.exists ? 'უკვე არსებობს - უცვლელი რჩება' : `შეიქმნება ${s.docs.length}`}`);
    if (!s.exists) [...s.docs.slice(0, 15).map((d) => `+ ${d.name || d.question || `${d.slug} (${d.status})`}`), ...(s.docs.length > 15 ? [`… და კიდევ ${s.docs.length - 15}`] : []), ...s.notes.map((n) => `! ${n}`)].forEach((x) => log(`    ${x}`));
  }
  log(`გადახდის ჩანაწერები: ${r.transactions ? `შეიქმნება ${r.orders.length} (უკვე გადახდილი შეკვეთები)` : 'არ იქმნება (--with-transactions)'}`);
  log(`უცვლელი რჩება: შეკვეთები (${r.orderCount}), პროდუქტები, კატეგორიები, ბრენდები, მარაგი, მომხმარებლები, როლები, პარამეტრები`);
  log(`კატალოგის იმპორტები (${r.imports}): გავლენა არ აქვს - გაუქმება იმავე პირობებით შეიძლება`);
  log(`ინდექსები: ${r.indexes.missing.length ? `შესაქმნელია ${r.indexes.missing.length} (${r.indexes.missing.join(', ')})` : 'ყველა ადგილზეა'}`);
  r.indexes.notes.forEach((n) => log(`    ! ${n}`));
  log(r.blockers.length ? `შეუძლებელია:\n${r.blockers.map((b) => `  ✗ ${b}`).join('\n')}` : `შემაფერხებელი არ არის; ჩაიწერება: ${r.writes}`);
};

const refuse = (report, log) => {
  if (!report.blockers.length) return;
  print(report, log);
  throw new Error('მიგრაცია არ შესრულდა - ბაზა უცვლელია');
};
const apply = async ({ log = console.log, ...options } = {}) => {
  const initial = await plan(options);
  refuse(initial, log);
  // კოლექცია და ინდექსი ტრანზაქციამდე: უნიკალურობა პარალელურ გაშვებასაც აჩერებს
  for (const Model of NEW_MODELS) {
    await Model.createCollection();
    await Model.createIndexes().catch((err) => {
      throw new Error(`${Model.collection.name}: ინდექსი ვერ შეიქმნა (${err.message}). არსებული ჩანაწერები უცვლელია, კონფიგურაცია არ ჩაწერილა`);
    });
  }
  if (!initial.writes) {
    log('ყველაფერი უკვე ადგილზეა - ბაზა უცვლელია');
    return initial;
  }
  let report;
  try {
    report = await inTransaction(async (session) => {
      const current = await plan({ ...options, session });
      refuse(current, log);
      const created = [];
      for (const s of current.steps.filter((x) => !x.exists && x.docs.length)) {
        await s.Model.insertMany(s.docs, { session });
        if (s.Model === Page) {
          const published = s.docs.filter((d) => d.version);
          if (published.length) await Page.PageRevision.insertMany(published.map((d) => ({ _id: stableId('revision', d.slug), page: d._id, version: 1, slug: d.slug, content: d.published, at: d.publishedAt, publishedBy: { name: 'მიგრაცია' } })), { session });
        }
        created.push(`${s.name}: ${s.docs.length}`);
      }
      for (const id of current.orders) await ensureTransaction(await Order.findById(id).session(session), session);
      if (current.orders.length) created.push(`გადახდის ჩანაწერები: ${current.orders.length}`);
      if (created.length) await StaffAudit.create([{ system: true, staffName: 'სერვერის ბრძანება', action: 'commerce-migrate', details: `კომერციის საწყისი კონფიგურაცია (${os.userInfo().username})`, next: created }], { session });
      return current;
    });
  } catch (err) {
    if (err.code === 11000) throw new Error('სხვა გაშვებამ იგივე ჩანაწერები უკვე დაამატა - გაუშვით --verify');
    throw err;
  }
  log(`შეიქმნა: ${report.writes}`);
  return report;
};

const verify = async ({ log = console.log, ...options } = {}) => {
  const r = await plan(options);
  const problems = [...r.blockers, ...r.indexes.missing.map((i) => `ინდექსი არ არსებობს: ${i}`), ...r.steps.filter((s) => !s.exists && s.docs.length).map((s) => `ცარიელია: ${s.name}`), ...(r.orders.length ? [`გადახდის ჩანაწერი არ აქვს: ${r.orders.length} შეკვეთა`] : [])];
  if (!problems.length) {
    const ids = new Set((await Location.find().select('_id').lean()).map((l) => String(l._id)));
    const orphans = await Location.countDocuments({ type: { $ne: 'country' }, parent: { $nin: [...ids] } });
    if (orphans) problems.push(`ლოკაცია მშობლის გარეშე: ${orphans}`);
    if (!(await DeliveryMethod.exists({ isActive: true }))) problems.push('აქტიური მიწოდების მეთოდი არ არის');
    if (!(await PaymentMethod.exists({ isActive: true }))) problems.push('აქტიური გადახდის მეთოდი არ არის');
    const unversioned = await Page.countDocuments({ status: 'published', version: { $lt: 1 } });
    if (unversioned) problems.push(`გამოქვეყნებული გვერდი ვერსიის გარეშე: ${unversioned}`);
  }
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : '  ✓ კონფიგურაცია ადგილზეა');
  return problems;
};

if (require.main === module) {
  const args = process.argv.slice(2);
  const unknown = args.filter((a) => !['--apply', '--verify', '--dry-run', '--with-transactions'].includes(a) && !a.startsWith('--confirm-db='));
  const options = { transactions: args.includes('--with-transactions') };
  (unknown.length ? Promise.reject(new Error(`უცნობი პარამეტრი: ${unknown.join(', ')}`)) : mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false }))
    .then(async () => {
      const { connection } = mongoose;
      console.log(`ბაზა: ${connection.db.databaseName} (${connection.host})`);
      if (args.includes('--verify')) return process.exitCode = (await verify(options)).length ? 1 : 0;
      if (!args.includes('--apply') || args.includes('--dry-run')) {
        console.log('[DRY RUN] არაფერი იწერება');
        const report = await plan(options);
        print(report);
        return process.exitCode = report.blockers.length ? 1 : 0;
      }
      confirmWriteTarget(connection, args, { authorizedDb: AUTHORIZED_DB });
      await apply(options);
      return process.exitCode = (await verify(options)).length ? 1 : 0;
    })
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

module.exports = { REGIONS, plan, print, apply, verify };
