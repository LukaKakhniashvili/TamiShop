import { useStore } from '../../context/StoreContext';
import { t } from '../../i18n';
import CategoryMenu from './CategoryMenu';

/** „კატალოგი" header-ში (desktop). ხე და თანმიმდევრობა — ადმინის კატეგორიებიდან */
const MegaMenu = ({ onNavigate }) => {
  const { menuRoots } = useStore();
  return (
    <div className="mega" id="mega-menu">
      {menuRoots.length ? <CategoryMenu categories={menuRoots} onNavigate={onNavigate} /> : <p className="muted">{t('კატეგორიები ჯერ არ არის')}</p>}
    </div>
  );
};
export default MegaMenu;
