import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api, { errorText } from '../api/axios';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/UIContext';
import { t } from '../i18n';
import Icon from './Icon';
import Overlay from './Overlay';
import { Alert, formatPrice } from './ui';

const label = (i) => [i.name, i.variantLabel && `(${i.variantLabel})`].filter(Boolean).join(' ');

/** იგივე ნივთები დღევანდელი ფასით: ცვლილებას მყიდველი ჯერ ხედავს და მერე ამატებს კალათაში */
const ReorderButton = ({ order, className = 'btn btn-sm' }) => {
  const { addLines } = useCart();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState(null);
  const add = (items) => {
    addLines(items);
    setReport(null);
    toast({ title: t('დაემატა კალათაში') });
    navigate('/cart');
  };
  const start = async () => {
    setBusy(true);
    try {
      const { data } = await api.get(`/order-reorder/${order._id}`);
      if (data.items.length && !data.changed.length && !data.unavailable.length) add(data.items);
      else setReport(data);
    } catch (err) {
      toast({ type: 'error', title: errorText(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button type="button" className={className} onClick={start} disabled={busy}>
        <Icon name="refresh" size={16} /> {t('თავიდან შეკვეთა')}
      </button>
      <Overlay
        open={Boolean(report)}
        onClose={() => setReport(null)}
        side="center"
        title={t('თავიდან შეკვეთა')}
        footer={
          report?.items.length > 0 && (
            <button type="button" className="btn btn-primary btn-block" onClick={() => add(report.items)}>
              {t('ხელმისაწვდომის დამატება კალათაში')}
            </button>
          )
        }
      >
        {report && (
          <div className="form-stack">
            {!report.items.length && <Alert type="warning">{t('ამ შეკვეთის პროდუქტები აღარ იყიდება.')}</Alert>}
            {report.changed.length > 0 && (
              <section>
                <h3>{t('შეიცვალა')}</h3>
                <ul className="plain-list">
                  {report.changed.map((c, i) => (
                    <li key={i}>
                      {label(c)}
                      <span className="muted">
                        {[c.oldPrice !== c.price && `${formatPrice(c.oldPrice)} → ${formatPrice(c.price)}`, c.quantity !== c.requested && t('ხელმისაწვდომია {n} ცალი', { n: c.quantity })].filter(Boolean).join(' · ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {report.unavailable.length > 0 && (
              <section>
                <h3>{t('ვერ დაემატება')}</h3>
                <ul className="plain-list">
                  {report.unavailable.map((c, i) => (
                    <li key={i}>
                      {label(c)}
                      <span className="muted">{c.code === 'OUT_OF_STOCK' ? t('ამოწურულია') : t('აღარ იყიდება')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </Overlay>
    </>
  );
};
export default ReorderButton;
