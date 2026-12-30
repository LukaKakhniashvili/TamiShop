import Img from '../components/Img';
import { shortDate } from '../utils/date';
import { formatPrice } from '../components/ui';
import AdminCrud from './AdminCrud';

const ACTIVE = { name: 'isActive', label: 'აქტიური', type: 'toggle', initial: true };
const SCHEDULE = [
  { name: 'startsAt', label: 'დაწყება', type: 'datetime', hint: 'ცარიელი - მაშინვე' },
  { name: 'endsAt', label: 'დასრულება', type: 'datetime', hint: 'ცარიელი - უვადოდ' },
];
const ORDER = { name: 'order', label: 'რიგითობა', type: 'number', step: '1', initial: 0, hint: 'ნაკლები ჩანს პირველი' };
const day = (d) => (d ? shortDate(d) : '…');
const period = { label: 'ვადა', render: (i) => (i.startsAt || i.endsAt ? `${day(i.startsAt)} – ${day(i.endsAt)}` : 'უვადო') };

export const AdminBrands = () => (
  <AdminCrud
    resource="brand" module="brands"
    title="ბრენდები"
    text="ბრენდის გვერდი, ლოგო და ფილტრი"
    nameOf={(i) => i.name}
    fields={[
      { name: 'name', label: 'სახელი', required: true, bilingual: true },
      { name: 'logo', label: 'ლოგო', type: 'image', hint: 'ოფიციალური ლოგო; ცარიელის შემთხვევაში ჩანს სახელი' },
      { name: 'description', label: 'აღწერა', type: 'textarea', bilingual: true },
      ORDER,
      { name: 'isFeatured', label: 'მთავარ გვერდზე, პოპულარულ ბრენდებში', type: 'toggle', initial: false },
      ACTIVE,
    ]}
    columns={[
      { label: 'ლოგო', render: (i) => (i.logo ? <Img className="thumb-sm" src={i.logo} small /> : '-') },
      { label: 'პოპულარული', render: (i) => (i.isFeatured ? 'კი' : '-') },
    ]}
  />
);

export const AdminBanners = () => (
  <AdminCrud
    resource="banner" module="banners"
    title="ბანერები"
    text="მთავარი გვერდის ბანერები განრიგით"
    nameOf={(i) => i.title}
    fields={[
      { name: 'title', label: 'სათაური', required: true, bilingual: true },
      { name: 'subtitle', label: 'ქვესათაური', bilingual: true },
      { name: 'imageDesktop', label: 'სურათი - კომპიუტერი', type: 'image', hint: 'რეკომენდებული: 1200×460' },
      { name: 'imageMobile', label: 'სურათი - ტელეფონი', type: 'image', hint: 'რეკომენდებული: 800×800; ცარიელი - გამოიყენება კომპიუტერის სურათი' },
      { name: 'ctaText', label: 'ღილაკის ტექსტი', bilingual: true },
      { name: 'targetUrl', label: 'ბმული', placeholder: '/offers' },
      ORDER,
      ...SCHEDULE,
      { name: 'showCountdown', label: 'დასრულებამდე დარჩენილი დროის ჩვენება', type: 'toggle', initial: false },
      ACTIVE,
    ]}
    columns={[{ label: 'სურათი', render: (i) => (i.imageDesktop ? <Img className="thumb-sm" src={i.imageDesktop} small /> : '-') }, period]}
  />
);

export const AdminCampaigns = () => (
  <AdminCrud
    resource="campaign" module="campaigns"
    title="კამპანიები"
    text="ელვისებური და სეზონური შეთავაზებები"
    nameOf={(i) => i.title}
    note="კამპანია აჯგუფებს პროდუქტებს და მართავს ჩვენების ვადას. ფასდაკლება პროდუქტის ფასში იწერება: კამპანიის დასრულების შემდეგ ფასი პროდუქტის გვერდიდან დააბრუნეთ."
    fields={[
      { name: 'title', label: 'სათაური', required: true, bilingual: true },
      { name: 'type', label: 'ტიპი', type: 'select', initial: 'flash', options: { flash: 'ელვისებური', seasonal: 'სეზონური' } },
      { name: 'description', label: 'აღწერა', type: 'textarea', bilingual: true },
      { name: 'image', label: 'სურათი', type: 'image' },
      { name: 'products', label: 'პროდუქტები', type: 'products' },
      ORDER,
      ...SCHEDULE,
      ACTIVE,
    ]}
    columns={[{ label: 'პროდუქტები', render: (i) => i.products.length }, period]}
  />
);

export const AdminPromoCodes = () => (
  <AdminCrud
    resource="promo-code" module="promo-codes"
    title="პრომოკოდები"
    text="ფასდაკლება შეკვეთის ჯამზე"
    nameOf={(i) => i.code}
    fields={[
      { name: 'code', label: 'კოდი', required: true },
      { name: 'description', label: 'აღწერა', hint: 'ჩანს მხოლოდ პანელში' },
      { name: 'type', label: 'ტიპი', type: 'select', initial: 'percent', options: { percent: 'პროცენტი', fixed: 'ფიქსირებული თანხა' } },
      { name: 'value', label: 'მნიშვნელობა (% ან ₾)', type: 'number', required: true },
      { name: 'minOrderTotal', label: 'მინიმალური შეკვეთა (₾)', type: 'number' },
      { name: 'maxDiscount', label: 'მაქსიმალური ფასდაკლება (₾)', type: 'number' },
      { name: 'usageLimit', label: 'გამოყენების ლიმიტი', type: 'number', step: '1', hint: 'ცარიელი - ულიმიტო' },
      { name: 'usageLimitPerCustomer', label: 'ლიმიტი ერთ მომხმარებელზე', type: 'number', step: '1' },
      ...SCHEDULE,
      ACTIVE,
    ]}
    columns={[
      { label: 'ფასდაკლება', render: (i) => (i.type === 'percent' ? `${i.value}%` : formatPrice(i.value)) },
      { label: 'გამოყენება', render: (i) => `${i.usedCount || 0}${i.usageLimit ? ` / ${i.usageLimit}` : ''}` },
      period,
    ]}
  />
);

export const AdminBundles = () => (
  <AdminCrud
    resource="bundle" module="bundles"
    title="კომპლექტები"
    text="„ხშირად ყიდულობენ ერთად“ - ფასდაკლება, როცა ყველა პროდუქტი კალათაშია"
    nameOf={(i) => i.title}
    fields={[
      { name: 'title', label: 'დასახელება', required: true, bilingual: true },
      { name: 'products', label: 'პროდუქტები', type: 'products', hint: 'მინიმუმ 2' },
      { name: 'discountPercent', label: 'ფასდაკლება (%)', type: 'number', initial: 0 },
      ...SCHEDULE,
      ACTIVE,
    ]}
    columns={[{ label: 'პროდუქტები', render: (i) => i.products.length }, { label: 'ფასდაკლება', render: (i) => `${i.discountPercent}%` }, period]}
  />
);
