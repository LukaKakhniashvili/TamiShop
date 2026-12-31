import api, { errorText } from '../api/axios';
import { DataTable, Filters, PageHead, Pill } from '../components/list';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/UIContext';
import { useList } from '../hooks/useList';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDateTime } from '../utils/date';
import { tr as text, useTr } from '../utils/i18n';
import { CHANNELS, DELIVERY_PILL as PILLS, DELIVERY_STATUS as STATUS, REASONS } from './marketingText';


const NotificationHistory = () => {
  const { tr } = useTr();
  const { can } = useAuth();
  const toast = useToast();
  const list = useList('/notification-delivery-list', { search: '', status: '', channel: '', category: '', event: '' });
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
      <PageHead title={tr('გაგზავნის ისტორია', 'Delivery history')} text={tr('მიმღების მისამართი დაფარულია', 'Recipient addresses are masked')} />
      <Filters list={list} fields={[
        { name: 'search', label: tr('ძიება', 'Search'), placeholder: tr('შეკვეთის ან დაბრუნების ნომერი', 'Order or return number') },
        { name: 'status', label: tr('სტატუსი', 'Status'), type: 'select', options: STATUS },
        { name: 'channel', label: tr('არხი', 'Channel'), type: 'select', options: CHANNELS },
        { name: 'category', label: tr('სახე', 'Kind'), type: 'select', options: { transactional: tr('შეკვეთა და ანგარიში', 'Orders and account'), marketing: tr('მარკეტინგი', 'Marketing') } },
        ...(templates ? [{ name: 'event', label: tr('მოვლენა', 'Event'), type: 'select', options: Object.fromEntries(templates.events.map((e) => [e.event, tr(e.ka, e.en)])) }] : []),
      ]} />
      <DataTable list={list} empty={tr('ჯერ არაფერი გაგზავნილა', 'Nothing has been sent yet')} columns={[
        { label: tr('მოვლენა', 'Event'), render: (d) => <strong>{text(d.eventKa, d.eventEn) || d.event}</strong>, sub: (d) => d.returnNumber || d.orderNumber },
        { label: tr('მიმღები', 'Recipient'), render: (d) => d.recipient, sub: (d) => `${CHANNELS[d.channel]} · ${d.language.toUpperCase()}` },
        { label: tr('სტატუსი', 'Status'), render: (d) => <Pill value={d.status} labels={STATUS} pills={PILLS} />, sub: (d) => REASONS[d.error] || d.error },
        { label: tr('მცდელობა', 'Attempts'), render: (d) => `${d.attempts} / ${list.data.maxAttempts}`, sub: (d) => (d.status === 'retry' ? `${tr('შემდეგი', 'next')}: ${shortDateTime(d.nextAttemptAt)}` : '') },
        { label: tr('დრო', 'Time'), className: 'nowrap', render: (d) => longDateTime(d.lastAttemptAt || d.createdAt) },
        { label: tr('მოქმედება', 'Actions'), className: 'right', render: (d) => d.canRetry && can('notifications.history.retry') && <button type="button" className="btn btn-sm" onClick={() => retry(d)}>{tr('ხელახლა გაგზავნა', 'Retry')}</button> },
      ]} />
    </div>
  );
};
export default NotificationHistory;
