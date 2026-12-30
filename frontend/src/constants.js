import { t } from './i18n';

// ბრენდი — ერთადერთი წყარო frontend-ისთვის (მეტა-ტეგები: index.html; წერილები: backend/constants/brand.js)
export const BRAND = { name: 'Arigato', signature: 'ありがとう', tagline: 'Since 2015' };

export const statusLabels = {
  pending: t('მოლოდინში'),
  processing: t('მუშავდება'),
  ready: t('მზადაა'),
  shipped: t('გაგზავნილია'),
  completed: t('დასრულებულია'),
  cancelled: t('გაუქმებულია'),
};

export const paymentMethodLabels = { card: t('ბარათით'), cod: t('მიღებისას'), bank_transfer: t('საბანკო გადარიცხვა'), exchange: t('გაცვლა') };

export const paymentStatusLabels = {
  pending: t('გადასახდელია'),
  processing: t('მუშავდება'),
  paid: t('გადახდილია'),
  pay_on_delivery: t('გადახდა მიტანისას'),
  failed: t('წარუმატებელი'),
  cancelled: t('გაუქმებული'),
  expired: t('ვადაგასული'),
  partially_refunded: t('ნაწილობრივ დაბრუნებული'),
  refunded: t('დაბრუნებულია'),
};

export const paymentStatusPill = {
  pending: 'pill-warning',
  processing: 'pill-info',
  paid: 'pill-success',
  pay_on_delivery: 'pill-info',
  failed: 'pill-danger',
  cancelled: 'pill-neutral',
  expired: 'pill-neutral',
  partially_refunded: 'pill-info',
  refunded: 'pill-neutral',
};

export const statusPill = {
  pending: 'pill-warning',
  processing: 'pill-info',
  ready: 'pill-accent',
  shipped: 'pill-accent',
  completed: 'pill-success',
  cancelled: 'pill-danger',
};

export const fulfillmentLabels = {
  not_started: t('არ დაწყებულა'),
  preparing: t('მზადდება'),
  ready: t('მზადაა'),
  dispatched: t('გადაეცა კურიერს'),
  in_transit: t('გზაშია'),
  out_for_delivery: t('კურიერი მოდის'),
  delivered: t('ჩაბარებულია'),
  failed: t('ჩაბარება ვერ მოხერხდა'),
  returned: t('უკან დაბრუნდა'),
  cancelled: t('გაუქმებულია'),
};

export const returnLabels = {
  requested: t('მოთხოვნილია'),
  under_review: t('განიხილება'),
  approved: t('დამტკიცებულია'),
  rejected: t('უარყოფილია'),
  awaiting_goods: t('ველოდებით საქონელს'),
  received: t('საქონელი მიღებულია'),
  inspected: t('შემოწმებულია'),
  refund_pending: t('თანხის დაბრუნება მიმდინარეობს'),
  completed: t('დასრულებულია'),
  cancelled: t('გაუქმებულია'),
};
export const returnPill = { requested: 'pill-warning', under_review: 'pill-warning', approved: 'pill-info', awaiting_goods: 'pill-info', received: 'pill-info', inspected: 'pill-info', refund_pending: 'pill-accent', completed: 'pill-success', rejected: 'pill-danger', cancelled: 'pill-neutral' };

export const conditionLabels = { new: t('ახალი'), refurbished: t('განახლებული'), used: t('მეორადი') };

// საინფორმაციო გვერდები: key — store-settings.pages-ის ველი
export const INFO_PAGES = {
  about: { path: '/about', title: t('ჩვენ შესახებ') },
  delivery: { path: '/delivery', title: t('მიწოდება') },
  payment: { path: '/payment-methods', title: t('გადახდის მეთოდები') },
  returns: { path: '/returns', title: t('დაბრუნება და გაცვლა') },
  warranty: { path: '/warranty', title: t('გარანტია') },
  privacy: { path: '/privacy', title: t('კონფიდენციალურობის პოლიტიკა') },
  terms: { path: '/terms', title: t('წესები და პირობები') },
};

/** გვერდის მისამართი საიტზე; payment-ს ისტორიულად სხვა ბმული აქვს */
export const pagePath = (slug) => INFO_PAGES[slug]?.path || `/${slug}`;
