/* თანამშრომლების როლები. შექმნა, შეცვლა და წაშლა მხოლოდ დაცულ ადმინისტრატორს შეუძლია (constants/permissions.js, level: admin) */
const asyncHandler = require('express-async-handler');
const Role = require('../models/Role');
const StaffUser = require('../models/StaffUser');
const StaffSession = require('../models/StaffSession');
const StaffMfaChallenge = require('../models/StaffMfaChallenge');
const { MODULES, REGISTRY, RESERVED_ROLE_KEYS, isDelegable, isPermission, withDependencies } = require('../constants/permissions');
const { assertPermission, auditDenial, hasPermission, recordAudit } = require('../middleware/auth');
const { confirmOperation, roleConfirmations } = require('../services/confirmation');
const { permissionsOf } = require('../services/staffAccess');
const { escapeRegex, httpError, isId, text } = require('../utils/helpers');

const PAGE_SIZE = 20;
const KEY_RE = /^[a-z][a-z0-9-]{1,39}$/;
const LATIN = { ა: 'a', ბ: 'b', გ: 'g', დ: 'd', ე: 'e', ვ: 'v', ზ: 'z', თ: 't', ი: 'i', კ: 'k', ლ: 'l', მ: 'm', ნ: 'n', ო: 'o', პ: 'p', ჟ: 'zh', რ: 'r', ს: 's', ტ: 't', უ: 'u', ფ: 'p', ქ: 'k', ღ: 'gh', ყ: 'q', შ: 'sh', ჩ: 'ch', ც: 'ts', ძ: 'dz', წ: 'ts', ჭ: 'ch', ხ: 'kh', ჯ: 'j', ჰ: 'h' };

// ---------------------------------------------------------------- შემოწმება

const nameInput = async (value, exceptId) => {
  const name = text(value, 60).replace(/\s+/g, ' ');
  if (!name) throw httpError(400, 'შეიყვანეთ როლის დასახელება', { code: 'ROLE_NAME_REQUIRED' });
  const nameKey = Role.nameKeyOf(name);
  if (await Role.exists({ nameKey, isDeleted: false, _id: { $ne: exceptId } })) throw nameTaken();
  return { name, nameKey };
};
const nameTaken = () => httpError(409, 'როლი ამ დასახელებით უკვე არსებობს', { code: 'ROLE_NAME_TAKEN' });
const isDuplicate = (err, field) => err.code === 11000 && Boolean(err.keyPattern?.[field]);

/** იდენტიფიკატორი დასახელებიდან; წაშლილი როლის გასაღები ხელახლა არ გამოიყენება */
const generateKey = async (source) => {
  const latin = [...source.toLowerCase()].map((c) => LATIN[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 32).replace(/-+$/, '');
  const base = latin.length < 2 || RESERVED_ROLE_KEYS.includes(latin) ? `role-${latin || 'custom'}` : latin;
  for (let i = 1; ; i++) {
    const key = i === 1 ? base : `${base}-${i}`;
    if (!(await Role.exists({ key }))) return key;
  }
};
const keyInput = async (value) => {
  const key = text(value, 60);
  if (!KEY_RE.test(key)) throw httpError(400, 'იდენტიფიკატორი: 2–40 სიმბოლო, პატარა ლათინური ასოები, ციფრები და ტირე; იწყება ასოთი', { code: 'ROLE_KEY_INVALID' });
  if (RESERVED_ROLE_KEYS.includes(key)) throw httpError(400, 'ეს იდენტიფიკატორი სისტემას ეკუთვნის', { code: 'ROLE_KEY_RESERVED' });
  if (await Role.exists({ key })) throw keyTaken();
  return key;
};
const keyTaken = () => httpError(409, 'როლი ამ იდენტიფიკატორით უკვე არსებობს', { code: 'ROLE_KEY_TAKEN' });

const permissionsInput = (value) => {
  if (!Array.isArray(value) || value.some((p) => typeof p !== 'string')) throw httpError(400, 'უფლებების სია არასწორია', { code: 'PERMISSIONS_INVALID' });
  const list = [...new Set(value)];
  const unknown = list.filter((p) => !isPermission(p));
  if (unknown.length) throw httpError(400, `უცნობი უფლება: ${unknown.slice(0, 5).join(', ')}`, { code: 'PERMISSION_UNKNOWN', permissions: unknown.slice(0, 20) });
  const reserved = list.filter((p) => !isDelegable(p));
  if (reserved.length) throw httpError(400, `უფლება მხოლოდ ადმინისტრატორს აქვს: ${reserved.join(', ')}`, { code: 'PERMISSION_NOT_DELEGABLE', permissions: reserved });
  const complete = withDependencies(list);
  const missing = complete.filter((p) => !list.includes(p));
  if (missing.length) throw httpError(400, `აკლია საჭირო უფლება: ${missing.join(', ')}`, { code: 'PERMISSION_DEPENDENCY', permissions: missing });
  return complete;
};

const findRole = async (id) => {
  const role = isId(id) ? await Role.findOne({ _id: id, isDeleted: false }).lean() : null;
  if (!role) throw httpError(404, 'როლი ვერ მოიძებნა');
  return role;
};
const findEditable = async (req) => {
  const role = await findRole(req.params.id);
  if (role.isProtected) {
    auditDenial(req, [], 'დაცული როლის შეცვლის მცდელობა');
    throw httpError(403, 'ადმინისტრატორის როლი დაცულია და არ იცვლება', { code: 'ROLE_PROTECTED' });
  }
  return role;
};
const conflict = () => httpError(409, 'როლი ამასობაში სხვამ შეცვალა. განაახლეთ მონაცემები და სცადეთ თავიდან.', { code: 'ROLE_CONFLICT' });
const staffCount = (id) => StaffUser.countDocuments({ roleId: id });

// ---------------------------------------------------------------- პასუხი

const AUTHORS = [{ path: 'createdBy', select: 'firstName lastName' }, { path: 'updatedBy', select: 'firstName lastName' }];
const present = ({ nameKey, isDeleted, deletedAt, __v, permissions, ...role }, count) => {
  const effective = permissionsOf({ ...role, permissions });
  return { ...role, permissions: effective, permissionCount: effective.length, staffCount: count, confirmations: roleConfirmations({ ...role, permissions }) };
};

// @desc    უფლებების რეესტრი მოდულების მიხედვით
// @route   GET /api/permission-list
const listPermissions = asyncHandler(async (req, res) =>
  res.json({ total: REGISTRY.size, modules: MODULES.map(({ key, ka, en }) => ({ key, ka, en, permissions: [...REGISTRY.values()].filter((p) => p.module === key).map((p) => ({ ...p, delegable: isDelegable(p.key) })) })) })
);

// @route   GET /api/role-list?search=&status=active|inactive&type=system|custom&page=&limit=
const listRoles = asyncHandler(async (req, res) => {
  const { status, type } = req.query;
  const search = text(req.query.search, 60);
  const filter = {
    isDeleted: false,
    ...(['active', 'inactive'].includes(status) ? { isActive: status === 'active' } : {}),
    ...(['system', 'custom'].includes(type) ? { isSystem: type === 'system' } : {}),
    ...(search ? { $or: ['name', 'nameEn', 'key'].map((f) => ({ [f]: { $regex: escapeRegex(search), $options: 'i' } })) } : {}),
  };
  const limit = Math.min(100, Math.max(1, Math.trunc(Number(req.query.limit)) || PAGE_SIZE));
  const page = Math.max(1, Math.trunc(Number(req.query.page)) || 1);
  const [roles, total, counts] = await Promise.all([
    Role.find(filter).sort({ isProtected: -1, isSystem: -1, createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).populate(AUTHORS).lean(),
    Role.countDocuments(filter),
    StaffUser.aggregate([{ $group: { _id: '$roleId', count: { $sum: 1 } } }]),
  ]);
  const byRole = new Map(counts.map((c) => [String(c._id), c.count]));
  res.json({ items: roles.map((r) => present(r, byRole.get(String(r._id)) || 0)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

const details = async (req, id) => {
  const role = await Role.findById(id).populate(AUTHORS).lean();
  const staff = await StaffUser.find({ roleId: id }).sort('firstName').select('firstName lastName email isActive').lean();
  // ვინ არის დანიშნული, მხოლოდ თანამშრომლების ნახვის უფლებით ჩანს; რაოდენობა — ყოველთვის
  return { ...present(role, staff.length), staff: hasPermission(req, 'staff.view') ? staff : null };
};
// @route   GET /api/role-details/:id
const getRole = asyncHandler(async (req, res) => res.json(await details(req, (await findRole(req.params.id))._id)));

// ---------------------------------------------------------------- ცვლილება

const insert = async (data) => {
  try {
    return await Role.create(data);
  } catch (err) {
    if (isDuplicate(err, 'nameKey')) throw nameTaken();
    if (isDuplicate(err, 'key')) throw keyTaken();
    throw err;
  }
};
const auditPermissions = async (req, role, previous, next) => {
  const granted = next.filter((p) => !previous.includes(p));
  const revoked = previous.filter((p) => !next.includes(p));
  if (granted.length) await recordAudit(req, req.staff, 'role-permission-grant', role._id, role.name, { role: role._id, next: granted });
  if (revoked.length) await recordAudit(req, req.staff, 'role-permission-revoke', role._id, role.name, { role: role._id, previous: revoked });
};
const summary = ({ key, name, nameEn, description, isActive, permissions }) => ({ key, name, nameEn, description, isActive, permissionCount: permissions.length });

// @desc    ახალი როლი: უფლებების გარეშე, თუ აშკარად არ არის მითითებული
// @route   POST /api/role-create   body: { name, nameEn?, key?, description?, isActive?, permissions?, stepUp? }
const createRole = asyncHandler(async (req, res) => {
  const { nameEn, key, description, isActive } = req.body;
  const { name, nameKey } = await nameInput(req.body.name);
  const permissions = permissionsInput(req.body.permissions ?? []);
  if (permissions.length) assertPermission(req, 'roles.permissions.manage');
  if (isActive === true) assertPermission(req, 'roles.activate');
  const english = text(nameEn, 60);
  const technical = key ? await keyInput(key) : await generateKey(english || name);
  await confirmOperation(req, 'role-create', { changed: permissions });
  const role = await insert({ key: technical, name, nameKey, nameEn: english, description: text(description, 300), permissions, isActive: isActive === true, createdBy: req.staff._id, updatedBy: req.staff._id });
  await auditPermissions(req, role, [], permissions);
  res.locals.audit = { target: role._id, role: role._id, details: role.name, next: summary(role) };
  res.status(201).json(await details(req, role._id));
});

// @desc    version — რომელ ვერსიას ხედავს ადმინისტრატორი; თუ სხვამ უკვე შეცვალა — 409
// @route   PUT /api/role-update/:id   body: { version, name?, nameEn?, description?, permissions?, stepUp? }
const updateRole = asyncHandler(async (req, res) => {
  const role = await findEditable(req);
  const { body } = req;
  if (body.key !== undefined && body.key !== role.key) throw httpError(400, 'როლის იდენტიფიკატორი არ იცვლება', { code: 'ROLE_KEY_IMMUTABLE' });
  if (!Number.isInteger(body.version)) throw httpError(400, 'მიუთითეთ როლის ვერსია', { code: 'ROLE_VERSION_REQUIRED' });
  if (body.version !== role.version) throw conflict();
  const update = {
    ...(body.name !== undefined ? await nameInput(body.name, role._id) : {}),
    ...(body.nameEn !== undefined ? { nameEn: text(body.nameEn, 60) } : {}),
    ...(body.description !== undefined ? { description: text(body.description, 300) } : {}),
  };
  const current = permissionsOf(role);
  if (body.permissions !== undefined) {
    const next = permissionsInput(body.permissions);
    const changed = [...next.filter((p) => !current.includes(p)), ...current.filter((p) => !next.includes(p))];
    if (changed.length) {
      assertPermission(req, 'roles.permissions.manage');
      await confirmOperation(req, 'role-update', { changed });
      update.permissions = next;
    }
  }
  const updated = await Role.findOneAndUpdate({ _id: role._id, version: role.version, isDeleted: false }, { $set: { ...update, updatedBy: req.staff._id }, $inc: { version: 1 } }, { returnDocument: 'after' })
    .lean()
    .catch((err) => {
      throw isDuplicate(err, 'nameKey') ? nameTaken() : err;
    });
  if (!updated) throw conflict();
  if (update.permissions) await auditPermissions(req, updated, current, update.permissions);
  res.locals.audit = { role: role._id, details: updated.name, previous: summary({ ...role, permissions: current }), next: summary(updated) };
  res.json(await details(req, role._id));
});

// @desc    გათიშვა თანამშრომლებს როლს უტოვებს, მაგრამ წვდომასა და სესიებს მაშინვე უწყვეტს; სანდო მოწყობილობები რჩება
// @route   PUT /api/role-status-update/:id   body: { isActive: boolean, stepUp? }
const updateRoleStatus = asyncHandler(async (req, res) => {
  const { isActive } = req.body;
  if (typeof isActive !== 'boolean') throw httpError(400, 'არასწორი სტატუსი');
  assertPermission(req, isActive ? 'roles.activate' : 'roles.deactivate');
  const role = await findEditable(req);
  if (role.isActive === isActive) return res.json(await details(req, role._id));
  await confirmOperation(req, 'role-status-update', { role, isActive });
  const updated = await Role.findOneAndUpdate({ _id: role._id, version: role.version, isDeleted: false }, { $set: { isActive, updatedBy: req.staff._id }, $inc: { version: 1 } });
  if (!updated) throw conflict();
  const affected = await StaffUser.find({ roleId: role._id }).distinct('_id');
  if (!isActive && affected.length) await Promise.all([StaffSession, StaffMfaChallenge].map((m) => m.deleteMany({ staff: { $in: affected } })));
  res.locals.audit = { action: isActive ? 'role-activate' : 'role-deactivate', role: role._id, details: `${role.name}; თანამშრომელი: ${affected.length}`, previous: { isActive: !isActive }, next: { isActive } };
  return res.json(await details(req, role._id));
});

// @desc    გადადის მხოლოდ მისანიჭებელი უფლებები; ახალი როლი გათიშულია, სისტემური და დაცული ნიშნების გარეშე
// @route   POST /api/role-duplicate/:id   body: { name?, stepUp? }
const duplicateRole = asyncHandler(async (req, res) => {
  const source = await findRole(req.params.id);
  assertPermission(req, 'roles.permissions.manage');
  let label = text(req.body.name, 60);
  if (!label) {
    const base = `${source.name.slice(0, 48)} (ასლი`;
    for (let i = 1; !label; i++) {
      const candidate = i === 1 ? `${base})` : `${base} ${i})`;
      if (!(await Role.exists({ nameKey: Role.nameKeyOf(candidate), isDeleted: false }))) label = candidate;
    }
  }
  const { name, nameKey } = await nameInput(label);
  await confirmOperation(req, 'role-duplicate', { role: source });
  const permissions = permissionsOf(source).filter(isDelegable);
  const role = await insert({ key: await generateKey(req.body.name ? name : `${source.key} copy`), name, nameKey, description: source.description, permissions, createdBy: req.staff._id, updatedBy: req.staff._id });
  await auditPermissions(req, role, [], permissions);
  res.locals.audit = { target: role._id, role: role._id, details: `${source.name} → ${role.name}`, previous: { source: source.key }, next: summary(role) };
  res.status(201).json(await details(req, role._id));
});

const assigned = (count) => httpError(409, `როლი მინიჭებული აქვს ${count} თანამშრომელს — ჯერ შეუცვალეთ მათ როლი`, { code: 'ROLE_ASSIGNED', staffCount: count });

// @desc    ლოგიკური წაშლა: როლი აღარ ჩანს და წვდომას არ იძლევა, ისტორია რჩება
// @route   DELETE /api/role-delete/:id   body: { stepUp? }
const deleteRole = asyncHandler(async (req, res) => {
  const role = await findEditable(req);
  const count = await staffCount(role._id);
  if (count) throw assigned(count);
  await confirmOperation(req, 'role-delete', { role });
  const deleted = await Role.findOneAndUpdate({ _id: role._id, version: role.version, isDeleted: false }, { $set: { isDeleted: true, isActive: false, deletedAt: new Date(), updatedBy: req.staff._id }, $inc: { version: 1 } });
  if (!deleted) throw conflict();
  // პარალელურად მინიჭებული როლი არ უნდა წაიშალოს: მინიჭება ჩანაწერის შემდეგ ამოწმებს როლს, წაშლა — თანამშრომლებს
  const late = await staffCount(role._id);
  if (late) {
    await Role.updateOne({ _id: role._id }, { $set: { isDeleted: false, isActive: role.isActive }, $unset: { deletedAt: 1 } });
    throw assigned(late);
  }
  res.locals.audit = { role: role._id, details: role.name, previous: summary(role) };
  res.json({ message: 'როლი წაიშალა' });
});

module.exports = { listPermissions, listRoles, getRole, createRole, updateRole, updateRoleStatus, duplicateRole, deleteRole };
