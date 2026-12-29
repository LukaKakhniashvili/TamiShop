/** კატეგორიის ფილტრები მშობლებისგან მემკვიდრეობით — იგივე წესი, რაც სერვერზე (backend/services/categoryTree.js) */
export const inheritedFilters = (categories, categoryId) => {
  const byId = new Map(categories.map((c) => [c._id, c]));
  const path = [];
  for (let c = byId.get(categoryId); c && !path.includes(c); c = byId.get(c.parentId)) path.unshift(c);
  const filters = new Map();
  path.forEach((c) => (c.filterConfiguration || []).forEach((f) => filters.set(f.key, f)));
  return [...filters.values()];
};
