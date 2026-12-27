import { Link } from 'react-router-dom';
import { t } from '../i18n';
import Img from './Img';

const BrandTile = ({ brand }) => (
  <Link to={`/brand/${brand.slug}`} className="brand-tile">
    {brand.logo ? <Img src={brand.logo} alt={brand.name} small /> : <strong>{brand.name}</strong>}
    <small>{t('{n} პროდუქტი', { n: brand.productCount })}</small>
  </Link>
);

export default BrandTile;
