import api from '../api/axios';
import { CheckList } from '../components/crm';
import { useRequest } from '../hooks/useRequest';
import { categoryOptions } from '../utils/categoryNavigation';
import { localized, tr } from '../utils/i18n';

const Categories = (props) => {
  const { data } = useRequest((signal) => api.get('/category-admin-list', { signal }).then((r) => r.data, () => []));
  return <CheckList {...props} label={tr('კატეგორიები (ქვეკატეგორიებიც)', 'Categories (subcategories included)')} options={categoryOptions(data || [], (c) => localized(c, 'name'))} />;
};
const Brands = (props) => {
  const { data } = useRequest((signal) => api.get('/brand-list', { signal }).then((r) => r.data, () => []));
  return <CheckList {...props} label={tr('ბრენდები', 'Brands')} options={(data || []).map((b) => [b._id, localized(b, 'name')])} />;
};
export const Segments = (props) => {
  const { data } = useRequest((signal) => api.get('/crm-segment-list', { signal }).then((r) => r.data.items, () => []));
  return <CheckList {...props} label={tr('კლიენტების სეგმენტები', 'Customer segments')} options={(data || []).filter((s) => s.isActive || props.value?.some((v) => (v._id || v) === s._id)).map((s) => [s._id, `${localized(s, 'name')} (${s.count ?? '-'})`])} />;
};
export const discountTypes = () => ({ percent: tr('პროცენტი', 'Percentage'), fixed: tr('ფიქსირებული თანხა', 'Fixed amount'), free_delivery: tr('უფასო მიწოდება', 'Free delivery') });

/** პირობები, რომლებიც პრომოკოდსა და პერსონალურ შეთავაზებას საერთო აქვს (backend: RULE_FIELDS) */
export const scopeFields = () => [
  { name: 'minQuantity', label: tr('მინიმალური რაოდენობა', 'Minimum quantity'), type: 'number', step: '1', hint: tr('შესაბამისი პროდუქტების ერთეული კალათაში; 0 - შეზღუდვა არ არის', 'Matching units in the cart; 0 - no minimum') },
  { name: 'products', label: tr('მხოლოდ ამ პროდუქტებზე', 'Only these products'), type: 'products', hint: tr('თუ პროდუქტი, კატეგორია და ბრენდი ცარიელია, ფასდაკლება მთელ კალათაზე მოქმედებს', 'When product, category and brand are all empty, the discount applies to the whole cart') },
  { name: 'categories', initial: [], render: ({ value, onChange }) => <Categories value={value || []} onChange={onChange} /> },
  { name: 'brands', initial: [], render: ({ value, onChange }) => <Brands value={value || []} onChange={onChange} /> },
  { name: 'firstOrderOnly', label: tr('მხოლოდ პირველ შეკვეთაზე', 'First order only'), type: 'toggle', initial: false },
];
export const combineFields = () => [
  { name: 'stackable', label: tr('შეთავსდება სხვა შეთავსებად ფასდაკლებასთან', 'Can combine with other combinable discounts'), type: 'toggle', initial: false },
  { name: 'combineWithBundles', label: tr('შეთავსდება კომპლექტის ფასდაკლებასთან', 'Can combine with bundle discounts'), type: 'toggle', initial: true },
  { name: 'priority', label: tr('რიგი', 'Priority'), type: 'number', step: '1', initial: 0, hint: tr('მეტი რიცხვი პირველი მოწმდება', 'Higher numbers are checked first') },
];
