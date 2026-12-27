import { t } from './i18n';

// ბრენდი — ერთადერთი წყარო frontend-ისთვის (მეტა-ტეგები: index.html; წერილები: backend/constants/brand.js)
export const BRAND = { name: 'Arigato', signature: 'ありがとう', tagline: 'Since 2015' };

export const orderStatuses = ['pending', 'processing', 'shipped', 'completed', 'cancelled'];

export const statusLabels = {
  pending: t('მოლოდინში'),
  processing: t('მუშავდება'),
  shipped: t('გაგზავნილია'),
  completed: t('დასრულებულია'),
  cancelled: t('გაუქმებულია'),
};

export const paymentMethodLabels = { card: t('ბარათით'), cod: t('კურიერთან') };

export const paymentStatusLabels = {
  pending: t('გადასახდელია'),
  paid: t('გადახდილია'),
  pay_on_delivery: t('გადახდა მიტანისას'),
  failed: t('წარუმატებელი'),
  cancelled: t('გაუქმებული'),
  refunded: t('დაბრუნებულია'),
};

export const paymentStatusPill = {
  pending: 'pill-warning',
  paid: 'pill-success',
  pay_on_delivery: 'pill-info',
  failed: 'pill-danger',
  cancelled: 'pill-neutral',
  refunded: 'pill-neutral',
};

export const statusPill = {
  pending: 'pill-warning',
  processing: 'pill-info',
  shipped: 'pill-accent',
  completed: 'pill-success',
  cancelled: 'pill-danger',
};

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
