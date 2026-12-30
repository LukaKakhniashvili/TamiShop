import { Link } from 'react-router-dom';
import { lineKey, useCart } from '../context/CartContext';
import { useLists } from '../context/ListsContext';
import { t } from '../i18n';
import Icon from './Icon';
import Img from './Img';
import { QuantityStepper, formatPrice } from './ui';

/** რაოდენობის შემცირებით გამოსწორებადი პრობლემა */
const isQuantityIssue = (issue) => ['INSUFFICIENT_STOCK', 'QUANTITY_LIMIT'].includes(issue?.code);
export const quantityIssueText = (issue, available) => (issue.code === 'QUANTITY_LIMIT' ? t('ერთ შეკვეთაში მაქსიმუმ {n} ცალი', { n: available }) : issue.code === 'INSUFFICIENT_STOCK' ? t('მარაგშია მხოლოდ {n} ცალი', { n: available }) : t(issue.message));

/** კალათის ხაზები — კალათის გვერდი და drawer */
const CartLines = ({ compact = false }) => {
  const { items, updateQuantity, removeFromCart } = useCart();
  const { inWishlist, toggleWishlist, wishlistEnabled } = useLists();
  return (
    <ul className={`cart-items ${compact ? 'compact' : ''}`}>
      {items.map((item) => {
        const key = lineKey(item);
        const blocked = item.issue && !isQuantityIssue(item.issue);
        const href = `/product/${item.slug || item.productId}${item.variantId ? `?variant=${item.variantId}` : ''}`;
        return (
          <li className={`cart-row ${blocked ? 'blocked' : ''}`} key={key}>
            <Link to={href} className="cart-row-img" tabIndex={-1} aria-hidden="true">
              <Img src={item.image} small />
            </Link>
            <div className="cart-row-info">
              <Link to={href} className="cart-row-name">
                {item.name || t('იტვირთება...')}
              </Link>
              {item.variantLabel && <span className="cart-row-unit">{item.variantLabel}</span>}
              {item.sku && !compact && <span className="cart-row-unit sku">{t('კოდი: {sku}', { sku: item.sku })}</span>}
              {item.issue && (
                <span className="field-error" role="status">
                  {isQuantityIssue(item.issue) ? (
                    <>
                      {quantityIssueText(item.issue, item.available)}{' '}
                      <button type="button" className="link" onClick={() => updateQuantity(key, item.available)}>
                        {t('შემცირება')}
                      </button>
                    </>
                  ) : (
                    t(item.issue.message)
                  )}
                </span>
              )}
              <div className="cart-row-controls">
                {!blocked && (
                  <QuantityStepper
                    size="sm"
                    value={item.quantity}
                    max={Math.max(item.quantity, Math.min(99, item.available ?? 99))}
                    onChange={(q) => updateQuantity(key, q)}
                    label={item.name}
                  />
                )}
                {!compact && wishlistEnabled && !inWishlist(item.productId) && (
                  <button
                    type="button"
                    className="remove-btn"
                    onClick={() => {
                      toggleWishlist({ _id: item.productId, name: item.name });
                      removeFromCart(key);
                    }}
                  >
                    <Icon name="heart" size={15} /> {t('სურვილებში გადატანა')}
                  </button>
                )}
                <button type="button" className="remove-btn" onClick={() => removeFromCart(key)} aria-label={t('{name} - წაშლა', { name: item.name })}>
                  <Icon name="trash" size={15} /> {!compact && t('წაშლა')}
                </button>
              </div>
            </div>
            {!blocked && (
              <div className="cart-row-total">
                <strong>{formatPrice(item.price * item.quantity)}</strong>
                {item.oldPrice && <s>{formatPrice(item.oldPrice * item.quantity)}</s>}
                {item.quantity > 1 && !compact && <small>{t('{price} / ცალი', { price: formatPrice(item.price) })}</small>}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
};
export default CartLines;
