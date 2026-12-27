import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import { t } from '../../i18n';
import CartLines from '../CartLines';
import Icon from '../Icon';
import Overlay from '../Overlay';
import { EmptyState, formatPrice } from '../ui';

const CartDrawer = () => {
  const { items, totalItems, subtotal, quote, drawerOpen, setDrawerOpen } = useCart();
  const location = useLocation();
  const close = () => setDrawerOpen(false);
  useEffect(() => setDrawerOpen(false), [location, setDrawerOpen]);

  const footer = items.length > 0 && (
    <>
      <div className="summary-row">
        <span>{t('ჯამი მიწოდების გარეშე')}</span>
        <strong>{formatPrice(quote ? quote.subtotal : subtotal)}</strong>
      </div>
      <div className="drawer-actions">
        <Link to="/cart" className="btn">
          {t('კალათის ნახვა')}
        </Link>
        <Link to="/checkout" className="btn btn-primary">
          {t('გაფორმება')} <Icon name="arrowRight" size={17} />
        </Link>
      </div>
    </>
  );
  return (
    <Overlay open={drawerOpen} onClose={close} side="right" title={t('კალათა ({n})', { n: totalItems })} className="cart-drawer" footer={footer}>
      {items.length ? (
        <CartLines compact />
      ) : (
        <EmptyState icon="cart" title={t('კალათა ცარიელია')} text={t('დაამატეთ პროდუქტი და ის აქ გამოჩნდება.')}>
          <Link to="/products" className="btn btn-primary" onClick={close}>
            {t('კატალოგის ნახვა')}
          </Link>
        </EmptyState>
      )}
    </Overlay>
  );
};
export default CartDrawer;
