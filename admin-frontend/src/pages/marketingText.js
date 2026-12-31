import { bilingual } from '../utils/i18n';

export const CHANNELS = bilingual({ in_app: ['ანგარიშში', 'In account'], email: ['ელ. ფოსტა', 'Email'], sms: ['SMS', 'SMS'] });
export const CONSENT_LABELS = bilingual({ inApp: ['შეტყობინება ანგარიშში', 'In-account notifications'], email: ['ელ. ფოსტა', 'Email'], sms: ['SMS', 'SMS'], promotional: ['აქციები და შეთავაზებები', 'Promotions and offers'], availability: ['მარაგში დაბრუნება', 'Back in stock'], priceDrop: ['ფასის შემცირება', 'Price drops'] });
export const CAMPAIGN_STATUS = bilingual({ draft: ['მონახაზი', 'Draft'], scheduled: ['დაგეგმილი', 'Scheduled'], processing: ['იგზავნება', 'Processing'], completed: ['დასრულებული', 'Completed'], paused: ['შეჩერებული', 'Paused'], cancelled: ['გაუქმებული', 'Cancelled'], failed: ['შეფერხდა', 'Failed'] });
export const CAMPAIGN_PILL = { draft: 'pill-neutral', scheduled: 'pill-info', processing: 'pill-accent', completed: 'pill-success', paused: 'pill-warning', cancelled: 'pill-neutral', failed: 'pill-danger' };
export const DELIVERY_STATUS = bilingual({ queued: ['რიგშია', 'Queued'], processing: ['იგზავნება', 'Processing'], retry: ['განმეორდება', 'Retry scheduled'], sent: ['მიღებულია პროვაიდერის მიერ', 'Accepted by the provider'], captured: ['სატესტოდ ჩაწერილია', 'Captured (test mode)'], failed: ['საბოლოოდ ვერ გაიგზავნა', 'Permanently failed'], skipped: ['არ გაიგზავნა', 'Skipped'] });
export const DELIVERY_PILL = { queued: 'pill-warning', processing: 'pill-info', retry: 'pill-warning', sent: 'pill-success', captured: 'pill-info', failed: 'pill-danger', skipped: 'pill-neutral' };
export const REASONS = bilingual({
  RECIPIENT_MISSING: ['მიმღების მისამართი არ არის', 'No recipient address'], CHANNEL_DISABLED: ['არხი გამორთულია', 'The channel is off'], NO_CONSENT: ['თანხმობა არ არის', 'No consent'], MARKETING_DELIVERY_DISABLED: ['გარე მარკეტინგული გაგზავნა გამორთულია', 'External marketing delivery is off'],
  SMS_NOT_CONFIGURED: ['SMS სერვისი გამართული არ არის', 'SMS is not configured'], FREQUENCY_LIMIT: ['კვირის ლიმიტი ამოწურულია', 'Weekly limit reached'], NO_LONGER_RELEVANT: ['აღარ არის აქტუალური', 'No longer relevant'], TEMPLATE_DISABLED: ['შაბლონი გამორთულია', 'The template is off'], CAMPAIGN_STOPPED: ['კამპანია შეჩერდა', 'The campaign was stopped'],
});
export const CART_STATUS = bilingual({ open: ['მიტოვებული', 'Abandoned'], recovered: ['შეკვეთით დასრულდა', 'Recovered'], removed: ['გაასუფთავა', 'Emptied'], resumed: ['დაბრუნდა კალათაში', 'Resumed'], expired: ['ვადა გავიდა', 'Expired'] });
export const CART_PILL = { open: 'pill-warning', recovered: 'pill-success', removed: 'pill-neutral', resumed: 'pill-info', expired: 'pill-neutral' };
