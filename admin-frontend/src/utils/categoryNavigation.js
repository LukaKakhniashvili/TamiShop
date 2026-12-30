/* კატეგორიების ხე პანელისთვის. წესები იგივეა, რაც სერვერზე: backend/services/categoryTree.js */
const position = (value) => (Number.isFinite(value) ? value : Infinity);
const compareBy = (field) => (a, b) => {
  const [x, y] = [position(a[field]), position(b[field])];
  if (x !== y) return x < y ? -1 : 1;
  if (a.name !== b.name) return a.name < b.name ? -1 : 1;
  return a._id < b._id ? -1 : 1;
};

export const buildTree = (list) => {
  const all = [...list].sort(compareBy('order'));
  const byId = new Map(all.map((c) => [c._id, c]));
  const parentOf = (c) => (byId.has(c.parentId) ? c.parentId : null);
  const children = new Map();
  all.forEach((c) => children.set(parentOf(c), [...(children.get(parentOf(c)) || []), c]));
  const childrenOf = (id) => children.get(id || null) || [];
  /** [მთავარი, ..., თვითონ] */
  const path = (id) => {
    const result = [];
    for (let c = byId.get(id); c && !result.includes(c); c = byId.get(c.parentId)) result.unshift(c);
    return result;
  };
  const flatten = (id = null, depth = 0) => childrenOf(id).flatMap((c) => [{ ...c, depth }, ...flatten(c._id, depth + 1)]);
  return {
    all,
    byId,
    childrenOf,
    path,
    siblingsOf: (c) => childrenOf(parentOf(c)),
    rows: flatten(),
    home: all.filter((c) => c.isFeatured).sort(compareBy('homeOrder')),
  };
};

/** არჩევანის სია სრული გზით: ერთნაირი სახელი სხვადასხვა მშობელში გასარჩევი რომ იყოს. [[id, 'სამოსი / შარვლები']] */
export const categoryOptions = (list, label = (c) => c.name) => {
  const tree = buildTree(list);
  return tree.rows.map((c) => [c._id, tree.path(c._id).map(label).join(' / ')]);
};

/** რა ჩანს საიტზე: { menu, menuReason, home, homeReason }; მიზეზი — CATEGORY_TEXT.reasons-ის გასაღები */
export const visibilityOf = (category, ancestors) => {
  const inactive = !category.isActive ? 'inactive' : ancestors.some((c) => !c.isActive) ? 'parentInactive' : '';
  const menuReason = inactive || (category.showInCatalog === false ? 'hidden' : ancestors.some((c) => c.showInCatalog === false) ? 'parentHidden' : '');
  return { menu: !menuReason, menuReason, home: Boolean(category.isFeatured) && !inactive, homeReason: category.isFeatured ? inactive : 'notFeatured' };
};

/** ელემენტის ახალ ადგილზე გადატანა; index სიის საზღვრებს გარეთ — უცვლელი */
export const moveItem = (list, from, to) => {
  if (from === to || to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
};
