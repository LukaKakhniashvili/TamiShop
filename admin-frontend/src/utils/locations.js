/** ლოკაციები იერარქიის რიგით: ყოველ ჩანაწერს ემატება depth და path (სახელები ზემოდან ქვემოთ) */
export const locationTree = (items, nameOf) => {
  const children = new Map();
  const ids = new Set(items.map((l) => l._id));
  items.forEach((l) => {
    const parent = ids.has(l.parent) ? l.parent : null;
    children.set(parent, [...(children.get(parent) || []), l]);
  });
  const result = [];
  const walk = (parent, depth, path) =>
    (children.get(parent) || []).forEach((l) => {
      const own = [...path, nameOf(l)];
      result.push({ ...l, depth, path: own });
      walk(l._id, depth + 1, own);
    });
  walk(null, 0, []);
  return result;
};
