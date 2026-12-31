import api from '../api/axios';
import Img from '../components/Img';
import { useRequest } from '../hooks/useRequest';
import { localized, tr, useTr } from '../utils/i18n';
import { shortDate } from '../utils/date';
import { formatPrice } from '../components/ui';
import AdminCrud from './AdminCrud';
import { Segments, combineFields, discountTypes, scopeFields } from './ruleFields';

const order = () => ({ name: 'order', label: tr('რიგითობა', 'Display order'), type: 'number', step: '1', initial: 0, hint: tr('ნაკლები ჩანს პირველი', 'Lower numbers come first') });
const active = () => ({ name: 'isActive', label: tr('აქტიური', 'Active'), type: 'toggle', initial: true });
const schedule = () => [
  { name: 'startsAt', label: tr('დაწყება', 'Start'), type: 'datetime', hint: tr('ცარიელი - მაშინვე', 'Empty - immediately') },
  { name: 'endsAt', label: tr('დასრულება', 'End'), type: 'datetime', hint: tr('ცარიელი - უვადოდ', 'Empty - no end date') },
];
const day = (d) => (d ? shortDate(d) : '…');
const period = () => ({ label: tr('ვადა', 'Period'), render: (i) => (i.startsAt || i.endsAt ? `${day(i.startsAt)} - ${day(i.endsAt)}` : tr('უვადო', 'No end date')) });

export const AdminBrands = () => (
  <AdminCrud
    resource="brand" module="brands"
    title={tr('ბრენდები', 'Brands')}
    text={tr('ბრენდის გვერდი, ლოგო და ფილტრი', 'Brand page, logo and filter')}
    nameOf={(i) => i.name}
    fields={[
      { name: 'name', label: tr('სახელი', 'Name'), required: true, bilingual: true },
      { name: 'logo', label: tr('ლოგო', 'Logo'), type: 'image', hint: tr('ოფიციალური ლოგო; ცარიელის შემთხვევაში ჩანს სახელი', 'Official logo; the name is shown when empty') },
      { name: 'description', label: tr('აღწერა', 'Description'), type: 'textarea', bilingual: true },
      order(),
      { name: 'isFeatured', label: tr('მთავარ გვერდზე, პოპულარულ ბრენდებში', 'On the homepage, in popular brands'), type: 'toggle', initial: false },
      active(),
    ]}
    columns={[
      { label: tr('ლოგო', 'Logo'), render: (i) => (i.logo ? <Img className="thumb-sm" src={i.logo} small /> : '-') },
      { label: tr('პოპულარული', 'Popular'), render: (i) => (i.isFeatured ? tr('კი', 'Yes') : '-') },
    ]}
  />
);

export const AdminBanners = () => (
  <AdminCrud
    resource="banner" module="banners"
    title={tr('ბანერები', 'Banners')}
    text={tr('მთავარი გვერდის ბანერები განრიგით', 'Scheduled homepage banners')}
    nameOf={(i) => i.title}
    fields={[
      { name: 'title', label: tr('სათაური', 'Title'), required: true, bilingual: true },
      { name: 'subtitle', label: tr('ქვესათაური', 'Subtitle'), bilingual: true },
      { name: 'imageDesktop', label: tr('სურათი - კომპიუტერი', 'Image - desktop'), type: 'image', hint: tr('რეკომენდებული: 1200×460', 'Recommended: 1200×460') },
      { name: 'imageMobile', label: tr('სურათი - ტელეფონი', 'Image - phone'), type: 'image', hint: tr('რეკომენდებული: 800×800; ცარიელი - გამოიყენება კომპიუტერის სურათი', 'Recommended: 800×800; when empty the desktop image is used') },
      { name: 'ctaText', label: tr('ღილაკის ტექსტი', 'Button text'), bilingual: true },
      { name: 'targetUrl', label: tr('ბმული', 'Link'), placeholder: '/offers' },
      order(),
      ...schedule(),
      { name: 'showCountdown', label: tr('დასრულებამდე დარჩენილი დროის ჩვენება', 'Show the time left until the end'), type: 'toggle', initial: false },
      active(),
    ]}
    columns={[{ label: tr('სურათი', 'Image'), render: (i) => (i.imageDesktop ? <Img className="thumb-sm" src={i.imageDesktop} small /> : '-') }, period()]}
  />
);

export const AdminCampaigns = () => (
  <AdminCrud
    resource="campaign" module="campaigns"
    title={tr('აქციების გვერდები', 'Sale pages')}
    text={tr('ელვისებური და სეზონური შეთავაზებები', 'Flash and seasonal offers')}
    nameOf={(i) => i.title}
    note={tr('კამპანია აჯგუფებს პროდუქტებს და მართავს ჩვენების ვადას. ფასდაკლება პროდუქტის ფასში იწერება: კამპანიის დასრულების შემდეგ ფასი პროდუქტის გვერდიდან დააბრუნეთ.', 'A campaign groups products and controls when they are shown. The discount itself is set in the product price: after the campaign ends, restore the price on the product page.')}
    fields={[
      { name: 'title', label: tr('სათაური', 'Title'), required: true, bilingual: true },
      { name: 'type', label: tr('ტიპი', 'Type'), type: 'select', initial: 'flash', options: { flash: tr('ელვისებური', 'Flash'), seasonal: tr('სეზონური', 'Seasonal') } },
      { name: 'description', label: tr('აღწერა', 'Description'), type: 'textarea', bilingual: true },
      { name: 'image', label: tr('სურათი', 'Image'), type: 'image' },
      { name: 'products', label: tr('პროდუქტები', 'Products'), type: 'products' },
      order(),
      ...schedule(),
      active(),
    ]}
    columns={[{ label: tr('პროდუქტები', 'Products'), render: (i) => i.products.length }, period()]}
  />
);

export const AdminPromoCodes = () => (
  <AdminCrud
    resource="promo-code" module="promo-codes"
    title={tr('პრომოკოდები', 'Promo codes')}
    text={tr('ფასდაკლება კალათაზე ან არჩეულ პროდუქტებზე. კონკრეტული კლიენტისთვის გამოიყენეთ პირადი შეთავაზება', 'A discount on the cart or on selected products. For specific customers use a personal offer')}
    nameOf={(i) => i.code}
    fields={[
      { name: 'code', label: tr('კოდი', 'Code'), required: true },
      { name: 'description', label: tr('აღწერა', 'Description'), hint: tr('ჩანს მხოლოდ პანელში', 'Shown only in the panel') },
      { name: 'automatic', label: tr('მოქმედებს ავტომატურად, კოდის შეყვანის გარეშე', 'Applies automatically, without entering the code'), type: 'toggle', initial: false },
      { name: 'title', label: tr('დასახელება კლიენტისთვის', 'Name shown to customers'), bilingual: true, required: true, when: (f) => f.automatic },
      { name: 'type', label: tr('ტიპი', 'Type'), type: 'select', initial: 'percent', options: discountTypes() },
      { name: 'value', label: tr('მნიშვნელობა (% ან ₾)', 'Value (% or ₾)'), type: 'number', required: true, when: (f) => f.type !== 'free_delivery' },
      { name: 'minOrderTotal', label: tr('მინიმალური შეკვეთა (₾)', 'Minimum order (₾)'), type: 'number' },
      { name: 'maxDiscount', label: tr('მაქსიმალური ფასდაკლება (₾)', 'Maximum discount (₾)'), type: 'number', when: (f) => f.type !== 'free_delivery' },
      { name: 'usageLimit', label: tr('გამოყენების ლიმიტი', 'Usage limit'), type: 'number', step: '1', hint: tr('ცარიელი - ულიმიტო', 'Empty - unlimited') },
      { name: 'usageLimitPerCustomer', label: tr('ლიმიტი ერთ მომხმარებელზე', 'Limit per customer'), type: 'number', step: '1' },
      ...scopeFields(),
      { name: 'segments', initial: [], render: ({ value, onChange }) => <Segments value={value || []} onChange={onChange} hint={tr('ცარიელი - ყველა კლიენტი', 'Empty - every customer')} /> },
      ...combineFields(),
      ...schedule(),
      active(),
    ]}
    columns={[
      { label: tr('ფასდაკლება', 'Discount'), render: (i) => (i.type === 'free_delivery' ? tr('უფასო მიწოდება', 'Free delivery') : i.type === 'percent' ? `${i.value}%` : formatPrice(i.value)) },
      { label: tr('გამოყენება', 'Usage'), render: (i) => `${i.usedCount || 0}${i.usageLimit ? ` / ${i.usageLimit}` : ''}` },
      period(),
    ]}
  />
);

export const AdminBundles = () => (
  <AdminCrud
    resource="bundle" module="bundles"
    title={tr('კომპლექტები', 'Bundles')}
    text={tr('„ხშირად ყიდულობენ ერთად“ - ფასდაკლება, როცა ყველა პროდუქტი კალათაშია', '"Frequently bought together" - a discount when all the products are in the cart')}
    nameOf={(i) => i.title}
    fields={[
      { name: 'title', label: tr('დასახელება', 'Name'), required: true, bilingual: true },
      { name: 'products', label: tr('პროდუქტები', 'Products'), type: 'products', hint: tr('მინიმუმ 2', 'At least 2') },
      { name: 'discountPercent', label: tr('ფასდაკლება (%)', 'Discount (%)'), type: 'number', initial: 0 },
      ...schedule(),
      active(),
    ]}
    columns={[{ label: tr('პროდუქტები', 'Products'), render: (i) => i.products.length }, { label: tr('ფასდაკლება', 'Discount'), render: (i) => `${i.discountPercent}%` }, period()]}
  />
);


export const AdminFaq = () => {
  useTr();
  return (
    <AdminCrud
      resource="faq" module="faq"
      title={tr('ხშირი კითხვები', 'FAQ')}
      text={tr('კითხვები და პასუხები მაღაზიის FAQ გვერდზე', 'Questions and answers on the store FAQ page')}
      nameOf={(i) => localized(i, 'question')}
      fields={[
        { name: 'question', label: tr('კითხვა', 'Question'), required: true, bilingual: true },
        { name: 'answer', label: tr('პასუხი', 'Answer'), type: 'textarea', required: true, bilingual: true },
        { name: 'category', label: tr('კატეგორია', 'Category'), bilingual: true, hint: tr('ერთნაირი კატეგორიის კითხვები ერთად ჩანს', 'Questions with the same category are shown together') },
        order(),
        active(),
      ]}
      columns={[{ label: tr('კატეგორია', 'Category'), render: (i) => localized(i, 'category') || '-' }, { label: tr('რიგითობა', 'Order'), render: (i) => i.order }]}
    />
  );
};

export const AdminReturnReasons = () => {
  useTr();
  return (
    <AdminCrud
      resource="return-reason" module="return-reasons"
      title={tr('დაბრუნების მიზეზები', 'Return reasons')}
      text={tr('რას ირჩევს კლიენტი მოთხოვნის გაგზავნისას', 'What the customer chooses when submitting a request')}
      nameOf={(i) => localized(i, 'name')}
      fields={[
        { name: 'name', label: tr('მიზეზი', 'Reason'), required: true, bilingual: true },
        { name: 'requiresComment', label: tr('კლიენტმა კომენტარი უნდა დაწეროს', 'The customer must add a comment'), type: 'toggle', initial: false },
        order(),
        active(),
      ]}
      columns={[{ label: tr('კომენტარი', 'Comment'), render: (i) => (i.requiresComment ? tr('სავალდებულო', 'Required') : tr('არასავალდებულო', 'Optional')) }]}
    />
  );
};

export const AdminPickupLocations = () => {
  useTr();
  const { data } = useRequest((signal) => api.get('/shipping-location-admin-list', { signal }).then((r) => r.data.items.filter((l) => l.type === 'city')));
  const cities = Object.fromEntries((data || []).map((c) => [c._id, localized(c, 'name')]));
  return (
    <AdminCrud
      resource="pickup-location" module="pickup-locations"
      title={tr('გატანის წერტილები', 'Pickup locations')}
      text={tr('სად შეუძლია კლიენტს შეკვეთის წაღება', 'Where customers can collect their orders')}
      nameOf={(i) => localized(i, 'name')}
      fields={[
        { name: 'name', label: tr('სახელი', 'Name'), required: true, bilingual: true },
        { name: 'city', label: tr('ქალაქი', 'City'), type: 'select', options: { '': tr('მითითებული არ არის', 'Not specified'), ...cities } },
        { name: 'address', label: tr('მისამართი', 'Address'), required: true, bilingual: true },
        { name: 'workingHours', label: tr('სამუშაო საათები', 'Working hours'), bilingual: true },
        { name: 'instructions', label: tr('ინსტრუქცია კლიენტისთვის', 'Instructions for the customer'), type: 'textarea', bilingual: true },
        { name: 'phone', label: tr('ტელეფონი', 'Phone') },
        { name: 'email', label: tr('ელ. ფოსტა', 'Email') },
        order(),
        active(),
      ]}
      columns={[{ label: tr('ქალაქი', 'City'), render: (i) => cities[i.city] || '-' }, { label: tr('მისამართი', 'Address'), render: (i) => localized(i, 'address') }, { label: tr('სამუშაო საათები', 'Hours'), render: (i) => localized(i, 'workingHours') || '-' }]}
    />
  );
};
