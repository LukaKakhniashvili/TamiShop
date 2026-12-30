import api, { errorText } from '../api/axios';
import { DataTable, Filters, PageHead, Pill } from '../components/list';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDateTime } from '../utils/date';
import { bilingual, tr as text, useTr } from '../utils/i18n';

const STATUS = bilingual({ queued: ['რიგშია', 'Queued'], sent: ['გაგზავნილია', 'Sent'], captured: ['სატესტოდ ჩაწერილია', 'Captured (test mode)'], failed: ['ვერ გაიგზავნა', 'Failed'], skipped: ['არ გაიგზავნა', 'Skipped'] });
const PILLS = { queued: 'pill-warning', sent: 'pill-success', captured: 'pill-info', failed: 'pill-danger', skipped: 'pill-neutral' };
const CHANNELS = bilingual({ email: ['ელ. ფოსტა', 'Email'], sms: ['SMS', 'SMS'] });

const NotificationHistory = () => {
  const { tr } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const list = useList('/notification-delivery-list', { search: '', status: '', channel: '', event: '' });
  const { data: templates } = useRequest((signal) => api.get('/notification-template-list', { signal }).then((r) => r.data, () => null), can('notifications.view') ? 'events' : null);
  const retry = async (d) => {
    try {
      await api.post(`/notification-delivery-retry/${d._id}`);
      toast({ title: tr('დაემატა რიგში', 'Queued again') });
      list.reload();
    } catch (err) {
      toast({ type: 'error', title: tr('ვერ შესრულდა', 'Action failed'), description: errorText(err) });
    }
  };
  return (
    <div>
      <PageHead title={tr('გაგზავნის ისტორია', 'Delivery history')} text={tr('ელ. ფოსტა და SMS. მიმღების მისამართი დაფარულია', 'Email and SMS. Recipient addresses are masked')} />
      <Filters list={list} fields={[
        { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('შეკვეთის ან დაბრუნების ნომერი', 'Order or return number') },
        { name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: STATUS },
        { name: 'channel', label: tr('არხი', 'Channel'), type: 'select', options: CHANNELS },
        ...(templates ? [{ name: 'event', label: tr('მოვლენა', 'Event'), type: 'select', options: Object.fromEntries(templates.events.map((e) => [e.event, tr(e.ka, e.en)])) }] : []),
      ]} />
      <DataTable list={list} empty={tr('ჯერ არაფერი გაგზავნილა', 'Nothing has been sent yet')} columns={[
        { label: tr('მოვლენა', 'Event'), render: (d) => <strong>{text(d.eventKa, d.eventEn) || d.event}</strong>, sub: (d) => d.returnNumber || d.orderNumber },
        { label: tr('მიმღები', 'Recipient'), render: (d) => d.recipient, sub: (d) => `${CHANNELS[d.channel]} · ${d.language.toUpperCase()}` },
        { label: tr('სტატუსი', 'Status'), render: (d) => <Pill value={d.status} labels={STATUS} pills={PILLS} />, sub: (d) => d.error },
        { label: tr('მცდელობა', 'Attempts'), render: (d) => `${d.attempts} / ${list.data.maxAttempts}`, sub: (d) => (d.status === 'queued' && d.attempts > 0 ? `${tr('შემდეგი', 'next')}: ${shortDateTime(d.nextAttemptAt)}` : '') },
        { label: tr('დრო', 'Time'), className: 'nowrap', render: (d) => longDateTime(d.lastAttemptAt || d.createdAt) },
        { label: tr('მოქმედება', 'Actions'), className: 'right', render: (d) => d.status === 'failed' && can('notifications.history.retry') && <button type="button" className="btn btn-sm" onClick={() => retry(d)}>{tr('ხელახლა გაგზავნა', 'Retry')}</button> },
      ]} />
    </div>
  );
};
export default NotificationHistory;
