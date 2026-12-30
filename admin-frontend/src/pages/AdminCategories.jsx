import { useEffect, useMemo, useState } from 'react';
import api, { errorText } from '../api/axios';
import Icon from '../components/Icon';
import { Alert, Field, IconInput, Loader, Tabs } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useConfirmAction, useToast } from '../context/UIContext';
import { categoryIcon } from '../utils/categoryIcon';
import { buildTree, moveItem, visibilityOf } from '../utils/categoryNavigation';
import { CATEGORY_TEXT } from '../utils/categoryText';
import { useLanguage } from '../utils/i18n';
import CategoryForm from './CategoryForm';
import CategoryTree, { MoveButtons } from './CategoryTree';
import { TranslationFilter } from './fields';

const AdminCategories = () => {
  const { can } = useAuth();
  const { lang, toggle } = useLanguage();
  const t = CATEGORY_TEXT[lang];
  const toast = useToast();
  const confirmAction = useConfirmAction();
  const [categories, setCategories] = useState(null);
  const [tab, setTab] = useState('list'); // list | home | form
  const [target, setTarget] = useState({}); // ფორმა: { category } ან { parent }
  const [expanded, setExpanded] = useState(new Set());
  const [search, setSearch] = useState('');
  const [translation, setTranslation] = useState('');
  const [busy, setBusy] = useState(false);
  const tree = useMemo(() => buildTree(categories || []), [categories]);
  const canNavigation = can('categories.navigation.manage');

  const load = () =>
    api.get('/category-admin-list', { params: { withStats: true } }).then(({ data }) => setCategories(data), () => {
      setCategories((c) => c || []);
      toast({ type: 'error', title: t.loadError });
    });
  useEffect(() => {
    load();
  }, []);

  // ძიებისას ნაპოვნი კატეგორია მშობლებთან ერთად ჩანს, რომ მისი ადგილი გასაგები იყოს
  const query = search.trim().toLowerCase();
  const filtering = Boolean(query || translation);
  const rows = useMemo(() => {
    if (!filtering) return tree.rows.filter((c) => tree.path(c._id).slice(0, -1).every((p) => expanded.has(p._id)));
    const found = tree.all.filter((c) => (!query || [c.name, c.nameEn, c.slug].some((v) => v?.toLowerCase().includes(query))) && (!translation || (c.translationStatus || 'missing') === translation));
    const ids = new Set(found.flatMap((c) => tree.path(c._id).map((p) => p._id)));
    return tree.rows.filter((c) => ids.has(c._id));
  }, [tree, expanded, query, translation, filtering]);

  const openForm = (next = {}) => {
    setTarget(next);
    setTab('form');
  };
  const closeForm = () => {
    setTarget({});
    setTab('list');
  };
  const toggleRow = (id) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** scope: catalog — ერთი მშობლის შვილები, home — მთავარი გვერდის ბარათები */
  const reorder = async (scope, list, category, to) => {
    const next = moveItem(list, list.findIndex((c) => c._id === category._id), to);
    if (next === list || busy) return;
    const previous = categories;
    const position = new Map(next.map((c, i) => [c._id, i]));
    const field = scope === 'home' ? 'homeOrder' : 'order';
    setBusy(true);
    setCategories(categories.map((c) => (position.has(c._id) ? { ...c, [field]: position.get(c._id) } : c)));
    try {
      await api.put('/category-reorder', { scope, ids: next.map((c) => c._id), expected: list.map((c) => c._id) });
      toast({ title: t.orderSaved });
    } catch (err) {
      setCategories(previous);
      toast({ type: 'error', title: t.orderFailed, description: errorText(err) });
      if (err.response?.status === 409) load();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (category) => {
    const done = await confirmAction(() => api.delete(`/category-delete/${category._id}`), { title: t.deleteTitle, message: t.deleteText(category.name), confirmText: t.delete });
    if (!done) return;
    toast({ title: t.deleted, description: category.name });
    load();
  };

  const saved = (form) => {
    toast({ title: target.category ? t.updated : t.created, description: form.name });
    // შენახული ქვეკატეგორია ხეში მაშინვე ჩანს
    if (form.parentId) setExpanded((prev) => new Set([...prev, ...tree.path(form.parentId).map((c) => c._id)]));
    closeForm();
    load();
  };

  return (
    <div>
      <div className="admin-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-sm" lang={lang === 'ka' ? 'en' : 'ka'} onClick={toggle}>{t.language}</button>
          {tab !== 'form' && can('categories.create') && (
            <button type="button" className="btn btn-primary" onClick={() => openForm()}>
              <Icon name="plus" size={18} /> {t.add}
            </button>
          )}
        </div>
      </div>

      <Tabs
        active={tab}
        onChange={(next) => (next === 'form' ? openForm() : (setTarget({}), setTab(next)))}
        tabs={[
          { id: 'list', label: t.listTab, icon: 'grid', count: tree.all.length },
          { id: 'home', label: t.homeTab, icon: 'home', count: tree.home.length },
          ...(target.category || can('categories.create') ? [{ id: 'form', label: target.category ? t.editTab : t.addTab, icon: target.category ? 'edit' : 'plus' }] : []),
        ]}
      />

      {!categories ? (
        <Loader />
      ) : tab === 'form' ? (
        <CategoryForm key={target.category?._id || target.parent?._id || 'new'} t={t} lang={lang} tree={tree} {...target} onSaved={saved} onCancel={closeForm} />
      ) : tab === 'home' ? (
        <>
          <Alert type="info">{t.homeText}</Alert>
          {tree.home.length ? (
            <ol className="card home-categories">
              {tree.home.map((c, i) => {
                const { home, homeReason } = visibilityOf(c, tree.path(c._id).slice(0, -1));
                return (
                  <li key={c._id}>
                    <span className="muted">{i + 1}</span>
                    <Icon name={categoryIcon(c)} size={20} />
                    <span>
                      <strong>{c.name}</strong>
                      <small className="muted">{home ? tree.path(c._id).slice(0, -1).map((p) => p.name).join(' / ') : t.reasons[homeReason]}</small>
                    </span>
                    {canNavigation && <MoveButtons t={t} name={c.name} index={i} total={tree.home.length} busy={busy} onMove={(to) => reorder('home', tree.home, c, to)} />}
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="card card-pad muted">{t.homeEmpty}</p>
          )}
        </>
      ) : (
        <>
          <div className="card filters">
            <div className="filters-grid">
              <Field label={t.search}><IconInput icon="search" type="search" className="input-sm" placeholder={t.searchHint} value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
              <TranslationFilter value={translation} onChange={setTranslation} />
              <div className="tree-actions">
                <button type="button" className="btn btn-sm" disabled={filtering} onClick={() => setExpanded(new Set(tree.all.map((c) => c._id)))}>{t.expandAll}</button>
                <button type="button" className="btn btn-sm" disabled={filtering} onClick={() => setExpanded(new Set())}>{t.collapseAll}</button>
              </div>
            </div>
            {canNavigation && <p className="field-hint tree-hint">{filtering ? t.orderFiltered : t.orderHint}</p>}
          </div>
          <CategoryTree
            t={t}
            tree={tree}
            rows={rows}
            expanded={expanded}
            forceOpen={filtering}
            onToggle={toggleRow}
            canOrder={canNavigation && !filtering}
            busy={busy}
            onMove={(c, to) => reorder('catalog', tree.siblingsOf(c), c, to)}
            onRejected={() => toast({ type: 'info', title: t.otherParent, description: t.otherParentText })}
            onEdit={(category) => openForm({ category })}
            onAddChild={(parent) => openForm({ parent })}
            onDelete={remove}
          />
        </>
      )}
    </div>
  );
};

export default AdminCategories;
