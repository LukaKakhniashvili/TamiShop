import api from '../api/axios';
import { Kpi, number } from '../components/charts';
import Icon from '../components/Icon';
import LoadError from '../components/LoadError';
import { PageHead, Pill, Row } from '../components/list';
import { Alert, Loader } from '../components/ui';
import { useRequest } from '../hooks/useRequest';
import { longDateTime, shortDate } from '../utils/date';
import { bilingual, tr } from '../utils/i18n';
import { DELIVERY_STATUS } from './marketingText';

const JOBS = bilingual({ 'order-expiry': ['ვადაგასული შეკვეთები', 'Expired orders'], 'notification-outbox': ['შეტყობინებების რიგი', 'Message queue'], 'notification-cleanup': ['ძველი შეტყობინებების გასუფთავება', 'Notification clean-up'], 'cart-recovery': ['მიტოვებული კალათები', 'Abandoned carts'], 'product-alerts': ['მარაგისა და ფასის შეხსენებები', 'Stock and price alerts'], 'campaign-dispatch': ['კამპანიების გაგზავნა', 'Campaign sending'] });
const STATUS = bilingual({ ok: ['წესრიგშია', 'OK'], running: ['სრულდება', 'Running'], late: ['აგვიანებს', 'Late'], failed: ['შეცდომა', 'Failed'], never: ['ჯერ არ შესრულებულა', 'Never run'] });
const PILL = { ok: 'pill-success', running: 'pill-info', late: 'pill-warning', failed: 'pill-danger', never: 'pill-neutral' };
const time = (v) => (v ? longDateTime(v) : '-');
const uptime = (s) => (s >= 86400 ? tr(`${Math.floor(s / 86400)} დღე`, `${Math.floor(s / 86400)} days`) : s >= 3600 ? tr(`${Math.floor(s / 3600)} სთ`, `${Math.floor(s / 3600)} h`) : tr(`${Math.max(1, Math.floor(s / 60))} წთ`, `${Math.max(1, Math.floor(s / 60))} min`));
const Yes = ({ ok, yes = tr('გამართულია', 'Configured'), no = tr('გამართული არ არის', 'Not configured') }) => <span className={`pill ${ok ? 'pill-success' : 'pill-neutral'}`}>{ok ? yes : no}</span>;
const Card = ({ title, children }) => <section className="card card-pad"><h2 className="card-title">{title}</h2><dl className="summary-details">{children}</dl></section>;

const every = (ms) => {
  const [n, ka, en] = ms >= 3600000 ? [ms / 3600000, 'საათში', 'h'] : ms >= 60000 ? [ms / 60000, 'წუთში', 'min'] : [ms / 1000, 'წამში', 's'];
  return tr(`ყოველ ${n} ${ka}`, `Every ${n} ${en}`);
};
const SystemHealth = () => {
  const { data: d, error, loading, reload } = useRequest((signal) => api.get('/system-health', { signal }).then((r) => r.data), 'health', { keep: true });
  if (error) return <LoadError error={error} reload={reload} />;
  if (!d) return <Loader />;
  const { proxy, notifications: n, queue } = d;
  const waiting = (queue.status.queued || 0) + (queue.status.processing || 0) + (queue.status.retry || 0);
  return (
    <div>
      <PageHead title={tr('სისტემის მდგომარეობა', 'System health')} text={`${tr('შემოწმდა', 'Checked')}: ${time(d.checkedAt)}`}><button type="button" className="btn btn-sm" onClick={reload} disabled={loading}><Icon name="refresh" size={16} /> {tr('განახლება', 'Refresh')}</button></PageHead>
      <div className="analytics" aria-busy={loading}>
        <Alert type={d.status === 'ok' ? 'success' : 'warning'}>{d.status === 'ok' ? tr('ყველა ძირითადი ნაწილი მუშაობს', 'All main parts are working') : tr('არის საკითხი, რომელსაც ყურადღება სჭირდება: იხილეთ ქვემოთ', 'Something needs attention: see below')}</Alert>
        {d.orders.unpaidWithoutDeadline > 0 && <Alert type="warning">{tr(`${d.orders.unpaidWithoutDeadline} გადაუხდელ შეკვეთას ვადა არ აქვს (ძველი ჩანაწერი) და თავისით არ გაუქმდება. შეკვეთებში აირჩიეთ „ვადის გარეშე ან ვადაგასული" და თითოეული ხელით გადაამოწმეთ.`, `${d.orders.unpaidWithoutDeadline} unpaid order(s) have no deadline (older records) and are not cancelled automatically. In Orders, choose "No deadline or overdue" and review each one.`)}</Alert>}
        {d.orders.overdue > 0 && <Alert type="warning">{tr(`${d.orders.overdue} შეკვეთას ვადა გაუვიდა და ჯერ არ დამუშავებულა.`, `${d.orders.overdue} order(s) passed the deadline and are not processed yet.`)}</Alert>}
        {proxy.needsReview && <Alert type="warning">{tr('კლიენტის IP მისამართი სწორად არ ისაზღვრება: შეამოწმეთ TRUST_PROXY. ლიმიტები და აუდიტი შეიძლება საერთო მისამართს იყენებდეს.', 'The client IP is not detected correctly: check TRUST_PROXY. Limits and the audit log may be using a shared address.')}</Alert>}
        {n.legacyTtlFrom && <Alert type="warning">{tr(`წინა ვერსიის ${n.legacy} შეტყობინება ავტომატურად წაიშლება ${shortDate(n.legacyTtlFrom)}-დან, თუ მიგრაცია მანამდე არ შესრულდა.`, `${n.legacy} notification(s) from the previous version will be deleted automatically from ${shortDate(n.legacyTtlFrom)} unless the migration runs first.`)}</Alert>}
        <div className="kpis">
          <Kpi label={tr('ბაზა', 'Database')} metric={d.database.ok ? `${d.database.ms} ms` : tr('მიუწვდომელია', 'Unavailable')} format={(v) => v} />
          <Kpi label={tr('მუშაობს', 'Uptime')} metric={d.server.uptimeSeconds} format={uptime} />
          <Kpi label={tr('მოთხოვნა, ბოლო საათი', 'Requests, last hour')} metric={d.server.requests} hint={tr(`საშუალოდ ${d.server.averageMs} ms`, `${d.server.averageMs} ms on average`)} />
          <Kpi label={tr('სერვერის შეცდომა', 'Server errors')} metric={d.server.errors} hint={tr(`ნელი: ${d.server.slow}`, `Slow: ${d.server.slow}`)} />
          <Kpi label={tr('რიგშია', 'Messages waiting')} metric={waiting} hint={queue.oldestWaiting ? `${tr('უძველესი', 'Oldest')}: ${time(queue.oldestWaiting)}` : ''} />
          <Kpi label={tr('ვერ გაიგზავნა, 7 დღე', 'Failed, 7 days')} metric={queue.status.failed || 0} />
        </div>
        <div className="table-wrap"><table className="table"><thead><tr><th>{tr('ფონური სამუშაო', 'Background job')}</th><th>{tr('სტატუსი', 'Status')}</th><th>{tr('ბოლო წარმატება', 'Last success')}</th><th>{tr('ხანგრძლივობა', 'Duration')}</th><th>{tr('შესრულდა / შეცდომა', 'Runs / failures')}</th></tr></thead>
          <tbody>{d.jobs.map((j) => <tr key={j.name}><td><strong>{JOBS[j.name] || j.name}</strong><span className="sub">{every(j.everyMs)}</span></td><td><Pill value={j.status} labels={STATUS} pills={PILL} />{j.lastError && <span className="sub">{j.lastError}</span>}</td><td className="nowrap">{time(j.lastSuccessAt)}</td><td>{j.durationMs === null ? '-' : `${number(j.durationMs)} ms`}</td><td>{number(j.runs)} / {number(j.failures)}</td></tr>)}</tbody></table></div>
        <div className="chart-grid">
          <Card title={tr('შეტყობინებები', 'Messages')}>
            {Object.entries(queue.status).map(([k, v]) => <Row key={k} label={DELIVERY_STATUS[k] || k}>{v}</Row>)}
            {Object.entries(queue.errors).map(([k, v]) => <Row key={k} label={k}>{v}</Row>)}
            <Row label={tr('ელ. ფოსტა', 'Email')}><Yes ok={d.messaging.email.configured && !d.messaging.email.consoleOnly} yes={d.messaging.email.provider.toUpperCase()} no={d.messaging.email.consoleOnly ? tr('სატესტო რეჟიმი', 'Test mode') : undefined} /></Row>
            <Row label="SMS"><Yes ok={d.messaging.sms.configured && !d.messaging.sms.test} no={d.messaging.sms.test ? tr('სატესტო რეჟიმი', 'Test mode') : undefined} /></Row>
            <Row label={tr('გარე მარკეტინგი', 'External marketing')}><Yes ok={d.messaging.marketingExternal} yes={tr('ჩართულია', 'On')} no={tr('გამორთულია', 'Off')} /></Row>
            <Row label={tr('შეტყობინების შენახვა', 'Notification retention')}>{tr(`${n.days} დღე`, `${n.days} days`)}</Row>
            <Row label={tr('ვადა გაუვიდა', 'Past retention')}>{n.expired} / {n.total}</Row>
            <Row label={tr('წინა ვერსიის, არ იშლება', 'Previous version, kept')}>{n.legacy}</Row>
          </Card>
          <Card title={tr('გადახდები', 'Payments')}>
            {d.payments.banks.map((b) => <Row key={b.id} label={tr(b.name, b.latin)}>{b.mode ? <span className={`pill ${b.mode === 'live' ? 'pill-success' : 'pill-info'}`}>{b.mode === 'live' ? tr('რეალური', 'Live') : tr('სატესტო', 'Test')}</span> : <Yes />}</Row>)}
            <Row label={tr('ბოლო ბარათით გადახდა', 'Last card payment')}>{time(d.payments.lastPaidAt)}</Row>
            <Row label={tr('ბანკის ბოლო პასუხი', 'Last bank callback')}>{time(d.payments.lastCallbackAt)}</Row>
            <Row label={tr('გადასაწყვეტი გამონაკლისი', 'Open exceptions')}>{d.payments.openExceptions}</Row>
          </Card>
          <Card title={tr('სერვერი და ვერსია', 'Server and version')}>
            <Row label={tr('ვერსია', 'Version')}>{d.build.version}{d.build.commit && ` (${d.build.commit})`}</Row><Row label="Node.js">{d.build.node}</Row><Row label={tr('გარემო', 'Environment')}>{d.build.environment}</Row><Row label={tr('მეხსიერება', 'Memory')}>{d.server.memoryMb} MB</Row>
          </Card>
          <Card title={tr('კლიენტის IP და პროქსი', 'Client IP and proxy')}>
            <Row label="TRUST_PROXY">{proxy.error || (proxy.configured === 'off' ? tr('გამორთულია', 'Off') : proxy.hops ?? tr('მისამართების სია', 'Address list'))}</Row><Row label={tr('თქვენი მისამართი სერვერისთვის', 'Your address as the server sees it')}>{proxy.detectedIp}</Row>
            {proxy.candidates.map((c) => <Row key={c.hops} label={`TRUST_PROXY=${c.hops}`}>{c.ip}</Row>)}
          </Card>
        </div>
        {proxy.candidates.length > 0 && <p className="field-hint">{tr('სწორია ის რიცხვი, რომლის გასწვრივაც თქვენი საჯარო მისამართია. დააყენეთ მხოლოდ ზუსტი რიცხვი: მეტი მნიშვნელობა მისამართის გაყალბების საშუალებას იძლევა.', 'The correct number is the one next to your own public address. Set exactly that number: a larger one lets visitors forge their address.')}</p>}
      </div>
    </div>
  );
};
export default SystemHealth;
