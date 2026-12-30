// საწყისი ქვეკატეგორიები (utils/categorySeedData.js): docs/mega-menu-category-navigation.md
//
//   npm run seed:categories                                      — სრული ანგარიში (არაფერი იწერება); იგივეა --dry-run
//   npm run seed:categories -- --apply --confirm-db=<ბაზა>       — შესრულება
//   npm run seed:categories -- --verify                          — შედეგის შემოწმება (არაფერი იწერება)
//
// კონფლიქტის გადაწყვეტა — ანგარიშში ნაჩვენები slug-ით, apply-საც და verify-საც იგივე პარამეტრები სჭირდება:
//   --resolve=<slug>=keep     არსებული რჩება თავის ადგილას, ახალი არ იქმნება
//   --resolve=<slug>=move     არსებული (ID, slug, სურათი, პროდუქტები და შვილები უცვლელია) გადადის შემოთავაზებულ მშობელში
//   --resolve=<slug>=create   არსებული რჩება და ახალიც იქმნება
// არსებული მთავარი კატეგორიების არასავალდებულო ცვლილებები (მხოლოდ შეუვსებელი მნიშვნელობა):
//   --root-names-en           ინგლისური სახელი იქ, სადაც ცარიელია
//   --root-homepage           მთავარი კატეგორიები მთავარ გვერდზე, თუ იქ ჯერ არც ერთი კატეგორია არ არის ჩართული
//
// არსებული კატეგორია, პროდუქტი, ფასი და მარაგი უცვლელია. სრულდება ერთ ტრანზაქციად; ხელახალი გაშვება დუბლიკატს არ ქმნის.
require('dotenv').config();
const os = require('os');
const mongoose = require('mongoose');
const Category = require('../models/Category');
const StaffAudit = require('../models/StaffAudit');
const { CATEGORY_ICONS } = require('../constants/categoryIcons');
const { byOrder, loadCategoryTree, lockCategories } = require('../services/categoryTree');
const { reindexProducts } = require('../services/productService');
const { confirmWriteTarget } = require('./dbTarget');
const { slugify } = require('./helpers');
const { inTransaction } = require('./transaction');
const TAXONOMY = require('./categorySeedData');

const AUTHORIZED_DB = 'tamishop_dev';
const ACTIONS = ['keep', 'move', 'create'];
const OLD_INDEX = 'name_1'; // სახელი მთელ ბაზაში უნიკალური იყო
const nameKey = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();

/** data-ს ხე ბრტყელ სიად: { slug, name, nameEn, icon, parent, level }; შეცდომიანი მონაცემი ბაზამდე ვერ მივა */
const flatten = (data = TAXONOMY) => {
  const result = [];
  const walk = (rows, parent, level) => rows.forEach(([slug, name, nameEn, icon, children = []]) => {
    const node = { slug, name, nameEn, icon, parent, level };
    if (slugify(slug) !== slug || result.some((n) => n.slug === slug)) throw new Error(`slug არასწორია ან მეორდება: ${slug}`);
    if (!name || !nameEn) throw new Error(`სახელი აკლია: ${slug}`);
    if (!CATEGORY_ICONS.includes(icon)) throw new Error(`უცნობი ხატულა: ${icon} (${slug})`);
    if (result.some((n) => n.parent === parent && nameKey(n.name) === nameKey(name))) throw new Error(`სახელი ერთ დონეზე მეორდება: ${name}`);
    result.push(node);
    walk(children, node, level + 1);
  });
  walk(data, null, 1);
  return result;
};

const parseOptions = (args) => {
  const resolve = {};
  for (const arg of args.filter((a) => a.startsWith('--resolve='))) {
    const [slug, action, ...rest] = arg.slice('--resolve='.length).split('=');
    if (!slug || rest.length || !ACTIONS.includes(action)) throw new Error(`არასწორი პარამეტრი: ${arg} (--resolve=<slug>=${ACTIONS.join('|')})`);
    resolve[slug] = action;
  }
  const known = ['--dry-run', '--apply', '--verify', '--root-names-en', '--root-homepage'];
  const unknown = args.filter((a) => !known.includes(a) && !/^--(resolve|confirm-db)=/.test(a));
  if (unknown.length) throw new Error(`უცნობი პარამეტრი: ${unknown.join(', ')}`);
  return { resolve, rootNames: args.includes('--root-names-en'), rootHomepage: args.includes('--root-homepage') };
};

/** მხოლოდ კითხვა. creates — ახალი ჩანაწერები, updates — არსებულის ცვლილებები, blockers — apply უარს ამბობს */
const plan = async ({ resolve = {}, rootNames = false, rootHomepage = false, session = null } = {}) => {
  const tree = await loadCategoryTree(session);
  const nodes = flatten();
  const pathOf = (c) => tree.path(c._id).map((x) => x.name).join(' / ');
  const describe = (c) => `${pathOf(c)} [${c.slug}] ${c._id}`;
  const report = { existing: [[], [], []], unknownRoots: [], reused: [], creates: [], updates: [], conflicts: [], missingRoots: [], duplicateNames: [], structure: [], blockers: [] };

  for (const c of tree.all) {
    report.existing[Math.min(tree.path(c._id).length, 3) - 1]?.push(describe(c));
    if (c.parentId && !tree.byId.has(String(c.parentId))) report.structure.push(`მშობელი არ არსებობს: ${describe(c)}`);
    if (c.parentId && tree.path(c._id)[0].parentId && tree.byId.has(String(tree.path(c._id)[0].parentId))) report.structure.push(`წრიული ბმა: ${describe(c)}`);
  }
  if (report.structure.length) report.blockers.push(`იერარქია დაზიანებულია: ${report.structure.length}`);

  // 1. ზუსტი დამთხვევა: slug სწორ მშობელში, ან სახელი იმავე მშობელში (იქ სახელი უნიკალურია)
  const matched = new Map(); // კვანძი → არსებული კატეგორია
  const taken = new Set();
  const conflict = (node, message, category) => report.conflicts.push({ slug: node.slug, message, category, node });
  for (const node of nodes) {
    const bySlug = tree.all.find((c) => c.slug === node.slug);
    if (node.level === 1) {
      if (bySlug && !bySlug.parentId) matched.set(node, bySlug);
      else report.missingRoots.push(`${node.name} / ${node.nameEn} [${node.slug}]${bySlug ? ` — slug სხვა კატეგორიას ეკუთვნის: ${describe(bySlug)}` : ''}`);
    } else {
      const parent = matched.get(node.parent);
      const here = parent ? tree.childrenOf(parent._id) : [];
      const byName = here.find((c) => nameKey(c.name) === nameKey(node.name));
      const slugHere = here.find((c) => c.slug === node.slug);
      if (byName && slugHere && byName !== slugHere) {
        report.blockers.push(`ორაზროვანია: ${node.name} [${node.slug}] ემთხვევა ორ კატეგორიას — ${describe(byName)}; ${describe(slugHere)}`);
        taken.add(byName).add(slugHere);
      } else if (slugHere || byName) matched.set(node, slugHere || byName);
    }
    if (matched.has(node)) taken.add(matched.get(node));
  }
  const rootOf = (node) => (node.parent ? rootOf(node.parent) : node);
  const available = (node) => matched.has(rootOf(node));

  // 2. იგივე სახელი ან slug სხვა ადგილას: ავტომატურად არ იცვლება, გადაწყვეტილებას ელოდება
  for (const node of nodes.filter((n) => n.level > 1 && !matched.has(n) && available(n))) {
    const root = matched.get(rootOf(node));
    const inside = new Set(tree.descendants(root._id).map(String));
    const free = tree.all.filter((c) => !taken.has(c));
    const slugOwner = tree.all.find((c) => c.slug === node.slug);
    const candidates = [...new Set([slugOwner, ...free.filter((c) => c.parentId && inside.has(String(c._id)) && nameKey(c.name) === nameKey(node.name))])].filter(Boolean);
    if (candidates.length > 1) report.blockers.push(`ორაზროვანია: ${node.name} [${node.slug}] — ${candidates.map(describe).join('; ')}`);
    else if (candidates.length) {
      conflict(node, slugOwner ? 'slug უკვე გამოყენებულია სხვა მშობელში' : 'იგივე სახელი სხვა დონეზეა', candidates[0]);
      taken.add(candidates[0]);
    }
  }
  const conflictOf = new Map(report.conflicts.map((c) => [c.node, c]));
  for (const c of report.conflicts) {
    c.resolution = resolve[c.slug];
    if (!c.resolution) report.blockers.push(`გადასაწყვეტია: --resolve=${c.slug}=${ACTIONS.join('|')}`);
    if (c.resolution === 'move' && !c.category.parentId) report.blockers.push(`${c.slug}: მთავარი კატეგორია ქვეკატეგორიად ვერ გადავა`);
  }
  const unused = Object.keys(resolve).filter((slug) => !nodes.some((n) => n.slug === slug));
  if (unused.length) report.blockers.push(`--resolve: უცნობი slug ${unused.join(', ')}`);

  // 3. რა შეიქმნება. ახალი კატეგორიები არსებულების შემდეგ დგება: არსებულის რიგითობა არ იცვლება
  const slugs = new Set(tree.all.map((c) => c.slug));
  const uniqueSlug = (slug) => {
    let result = slug;
    for (let i = 2; slugs.has(result); i++) result = `${slug}-${i}`;
    slugs.add(result);
    return result;
  };
  const moving = new Set(report.conflicts.filter((c) => c.resolution === 'move').map((c) => String(c.category._id)));
  const nextOrder = new Map();
  const place = (parentNode) => {
    if (!nextOrder.has(parentNode)) {
      const parent = matched.get(parentNode);
      const siblings = parent ? tree.childrenOf(parent._id).filter((c) => !moving.has(String(c._id))) : [];
      nextOrder.set(parentNode, siblings.reduce((max, c) => Math.max(max, Number.isFinite(c.order) ? c.order : -1), -1) + 1);
    }
    nextOrder.set(parentNode, nextOrder.get(parentNode) + 1);
    return nextOrder.get(parentNode) - 1;
  };
  const ids = new Map([...matched].map(([node, c]) => [node, c._id]));
  for (const node of nodes.filter((n) => n.level > 1 && available(n))) {
    const found = conflictOf.get(node);
    if (matched.has(node)) {
      report.reused.push({ node, category: matched.get(node) });
      continue;
    }
    if (found?.resolution === 'keep') {
      ids.set(node, found.category._id);
      report.reused.push({ node, category: found.category, kept: true });
      continue;
    }
    if (found?.resolution === 'move') {
      ids.set(node, found.category._id);
      report.updates.push({ category: found.category, kind: 'move', set: { parentNode: node.parent, order: place(node.parent) } });
      continue;
    }
    ids.set(node, new mongoose.Types.ObjectId());
    report.creates.push({ node, _id: ids.get(node), order: place(node.parent), slug: uniqueSlug(node.slug) });
  }
  for (const item of [...report.creates, ...report.updates.map((u) => u.set)]) item.parentId = ids.get(item.node?.parent || item.parentNode);

  // 4. მთავარი კატეგორიები: ცვლილება მხოლოდ აშკარა პარამეტრით, მაგრამ ანგარიშში ყოველთვის ჩანს
  const roots = nodes.filter((n) => n.level === 1 && matched.has(n));
  report.roots = {
    missingNamesEn: roots.filter((n) => !matched.get(n).nameEn).map((node) => ({ node, category: matched.get(node) })),
    featured: tree.all.filter((c) => c.isFeatured).map(describe),
  };
  if (rootNames) report.roots.missingNamesEn.forEach(({ node, category }) => report.updates.push({ category, kind: 'nameEn', set: { nameEn: node.nameEn } }));
  if (rootHomepage && !report.roots.featured.length) {
    roots.map((n) => matched.get(n)).filter((c) => c.isActive).sort(byOrder).forEach((category, homeOrder) => report.updates.push({ category, kind: 'homepage', set: { isFeatured: true, homeOrder } }));
  }

  const names = new Map();
  for (const node of nodes.filter((n) => n.level > 1)) names.set(node.name, [...(names.get(node.name) || []), node.parent.name]);
  report.duplicateNames = [...names].filter(([, parents]) => parents.length > 1).map(([name, parents]) => `${name}: ${parents.join(', ')}`);
  report.unknownRoots = tree.childrenOf(null).filter((c) => !taken.has(c)).map(describe);
  const indexes = await Category.collection.indexes().catch(() => []);
  report.oldIndex = indexes.some((i) => i.name === OLD_INDEX && i.unique);
  report.newIndex = indexes.some((i) => i.unique && i.key.parentId && i.key.name);
  report.counts = { children: report.creates.filter((c) => c.node.level === 2).length, grandchildren: report.creates.filter((c) => c.node.level === 3).length, create: report.creates.length, update: new Set(report.updates.map((u) => String(u.category._id))).size };
  report.nodes = nodes;
  return report;
};

const print = (r, log = console.log) => {
  const list = (title, rows) => {
    log(`${title}: ${rows.length}`);
    rows.forEach((x) => log(`    ${x}`));
  };
  log('=== არსებული (უცვლელი) ===');
  ['მთავარი', 'ქვეკატეგორია', 'მესამე დონე და უფრო ღრმა'].forEach((title, i) => list(title, r.existing[i]));
  list('გამოყენებული არსებული ქვეკატეგორიები', r.reused.map(({ node, category, kept }) => `${node.name} → ${category._id} [${category.slug}]${kept ? ' (თავის ადგილას რჩება)' : ''}`));
  if (r.unknownRoots.length) list('მთავარი კატეგორია შემოთავაზების გარეშე', r.unknownRoots);
  log('=== ახალი ===');
  for (const root of r.nodes.filter((n) => n.level === 1)) {
    const items = r.creates.filter(({ node }) => (node.level === 2 ? node.parent : node.parent.parent) === root);
    if (!items.length) continue;
    log(`${root.name} / ${root.nameEn} [${root.slug}]`);
    items.forEach(({ node, order, slug }) => log(`${node.level === 2 ? '    + ' : `        ${r.creates.some((c) => c.node === node.parent) ? '' : `(${node.parent.name}) `}+ `}${order}. ${node.name} / ${node.nameEn} [${slug}] ხატულა: ${node.icon}`));
  }
  log('ყველა ახალი: აქტიური — კი, კატალოგში — კი, მთავარ გვერდზე — არა, სურათი — არა');
  log('=== არსებულის ცვლილება ===');
  const kinds = { move: (u) => `გადადის: „${r.nodes.find((n) => n === u.set.parentNode).name}", რიგითობა ${u.set.order}`, nameEn: (u) => `ინგლისური სახელი: ${u.set.nameEn}`, homepage: (u) => `მთავარ გვერდზე, რიგითობა ${u.set.homeOrder}` };
  list('შეიცვლება', r.updates.map((u) => `${u.category.name} [${u.category.slug}]: ${kinds[u.kind](u)}`));
  if (r.roots.missingNamesEn.length && !r.updates.some((u) => u.kind === 'nameEn')) list('ინგლისური სახელი არ აქვს (შეავსებს --root-names-en)', r.roots.missingNamesEn.map(({ node, category }) => `${category.name} → ${node.nameEn}`));
  log(`მთავარ გვერდზე ახლა ჩართულია: ${r.roots.featured.length}${r.roots.featured.length || r.updates.some((u) => u.kind === 'homepage') ? '' : ' — „პოპულარული კატეგორიები" დამალულია (ჩართავს --root-homepage ან პანელი)'}`);
  r.roots.featured.forEach((x) => log(`    ${x}`));
  log('=== შემოწმება ===');
  if (r.missingRoots.length) list('მთავარი კატეგორია ვერ მოიძებნა — მისი ქვეკატეგორიები გამოტოვებულია', r.missingRoots);
  list('კონფლიქტი', r.conflicts.map((c) => `${c.node.parent.name} / ${c.node.name} [${c.slug}] — ${c.message}: ${c.category.name} [${c.category.slug}] ${c.category._id}; გადაწყვეტა: ${c.resolution || 'არ არის'}`));
  list('ერთნაირი სახელი სხვადასხვა მშობელში (დასაშვებია)', r.duplicateNames);
  list('დაზიანებული იერარქია', r.structure);
  log(`ინდექსი: ${r.oldIndex ? `${OLD_INDEX} (სახელი მთელ ბაზაში უნიკალური) წაიშლება; ` : ''}${r.newIndex ? 'parentId + name უკვე არსებობს' : 'დაემატება უნიკალური parentId + name'}`);
  log(`შეიქმნება: ${r.counts.create} (ქვეკატეგორია ${r.counts.children}, მესამე დონე ${r.counts.grandchildren}); შეიცვლება არსებული: ${r.counts.update}`);
  log(r.blockers.length ? `შეუძლებელია:\n${r.blockers.map((x) => `  ✗ ${x}`).join('\n')}` : 'შემაფერხებელი არ არის');
};

const refuse = (report, log) => {
  if (!report.blockers.length) return;
  print(report, log);
  throw new Error('კატეგორიები არ დამატებულა — ბაზა უცვლელია');
};

const apply = async ({ log = console.log, ...options } = {}) => {
  const initial = await plan(options);
  refuse(initial, log);
  if (!initial.creates.length && !initial.updates.length && initial.newIndex && !initial.oldIndex) {
    log('ყველაფერი უკვე ადგილზეა — ბაზა უცვლელია');
    return initial;
  }
  // ახალი ინდექსი ჯერ იქმნება, ძველი მერე იშლება: სახელი დაუცველი არც ერთ მომენტში არ რჩება
  await Category.createCollection();
  await Category.collection.createIndex({ parentId: 1, name: 1 }, { unique: true });
  const indexes = await Category.collection.indexes();
  if (indexes.some((i) => i.name === OLD_INDEX && i.unique)) await Category.collection.dropIndex(OLD_INDEX);

  const report = await inTransaction(async (session) => {
    await lockCategories(session);
    const current = await plan({ ...options, session });
    refuse(current, log);
    if (current.creates.length) {
      await Category.create(current.creates.map(({ _id, node, slug, order, parentId }) => ({ _id, name: node.name, nameEn: node.nameEn, slug, icon: node.icon, parentId, order })), { session, ordered: true });
    }
    for (const { category, set } of current.updates) {
      const { parentNode, ...fields } = set;
      await Category.updateOne({ _id: category._id }, { $set: fields }, { session });
    }
    if (current.creates.length || current.updates.length) {
      const line = (c) => `${c.name} [${c.slug}]`;
      await StaffAudit.create([{
        system: true,
        staffName: 'სერვერის ბრძანება',
        action: 'category-seed',
        details: `დაემატა ${current.counts.create}, შეიცვალა ${current.counts.update} (${os.userInfo().username})`,
        previous: current.updates.map((u) => `${line(u.category)}: ${JSON.stringify(Object.fromEntries(Object.keys(u.set).filter((k) => k !== 'parentNode').map((k) => [k, u.category[k] ?? null])))}`),
        next: [...current.updates.map(({ category, set: { parentNode, ...set } }) => `${line(category)}: ${JSON.stringify(set)}`), ...current.creates.map(({ node, slug }) => `+ ${node.parent.name} / ${node.name} [${slug}]`)],
      }], { session });
    }
    return current;
  });
  // საძიებო ტექსტი კატეგორიების სახელებს შეიცავს; პროდუქტის სხვა ველი არ იცვლება
  const affected = report.updates.filter((u) => u.kind !== 'homepage').map((u) => u.category._id);
  let reindexed = 0;
  if (affected.length) {
    const tree = await loadCategoryTree();
    reindexed = await reindexProducts({ category: { $in: affected.flatMap((id) => tree.descendants(id)) } });
  }
  log(`დაემატა: ${report.counts.create} (ქვეკატეგორია ${report.counts.children}, მესამე დონე ${report.counts.grandchildren}); შეიცვალა არსებული: ${report.counts.update}; საძიებო ტექსტი განახლდა: ${reindexed}`);
  return report;
};

const verify = async ({ log = console.log, ...options } = {}) => {
  const r = await plan(options);
  const problems = [
    ...r.blockers,
    ...(r.creates.length ? [`არ არსებობს: ${r.creates.length} (${r.creates.slice(0, 5).map((c) => c.slug).join(', ')}${r.creates.length > 5 ? '…' : ''})`] : []),
    ...(r.updates.length ? [`შესასრულებელი ცვლილება: ${r.counts.update}`] : []),
    ...(r.oldIndex ? [`ძველი ინდექსი დარჩა: ${OLD_INDEX}`] : []),
    ...(r.newIndex ? [] : ['უნიკალური ინდექსი არ არის: parentId + name']),
  ];
  log(problems.length ? problems.map((p) => `  ✗ ${p}`).join('\n') : `  ✓ ყველა კატეგორია ადგილზეა: ${r.reused.length}; იერარქია და ინდექსები სწორია`);
  return problems;
};

if (require.main === module) {
  const args = process.argv.slice(2);
  Promise.resolve()
    .then(() => parseOptions(args))
    .then(async (options) => {
      await mongoose.connect(process.env.MONGO_URI, { autoIndex: false, autoCreate: false });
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

module.exports = { flatten, parseOptions, plan, print, apply, verify };
