import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import { categoryIcon } from '../../utils/categoryIcon';
import Icon from '../Icon';

/** კატეგორია ჩამოსაშლელი ქვეკატეგორიებით (ნებისმიერი სიღრმე) — მობილური და სენსორული ეკრანი */
const CategoryBranch = ({ category, depth = 0 }) => {
  const { menuChildrenOf } = useStore();
  const [open, setOpen] = useState(false);
  const children = menuChildrenOf(category._id);
  return (
    <li>
      <div className="mm-row" style={{ paddingLeft: Math.min(depth, 6) * 22 }}>
        <Link to={`/category/${category.slug}`}>
          {depth === 0 && <Icon name={categoryIcon(category)} size={20} />}
          {category.name}
        </Link>
        {children.length > 0 && (
          <button type="button" className="icon-btn" aria-expanded={open} aria-label={t('{name}: ქვეკატეგორიები', { name: category.name })} onClick={() => setOpen(!open)}>
            <Icon name="chevronDown" size={18} />
          </button>
        )}
      </div>
      {open && (
        <ul>
          {children.map((c) => (
            <CategoryBranch key={c._id} category={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
};
export default CategoryBranch;
