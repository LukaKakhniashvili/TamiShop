const SUBJECTS = {
  'admin-auth': 'ავტორიზაცია', 'admin-user': 'თანამშრომელი', 'admin-dashboard': 'მთავარი გვერდი', 'role-permission': 'როლის უფლებები', role: 'როლი', permission: 'უფლებები', audit: 'აუდიტი', customer: 'კლიენტი', order: 'შეკვეთა', product: 'პროდუქტი', inventory: 'მარაგი',
  category: 'კატეგორია', brand: 'ბრენდი', banner: 'ბანერი', campaign: 'კამპანია', 'promo-code': 'პრომოკოდი', bundle: 'კომპლექტი', review: 'შეფასება', 'store-settings': 'პარამეტრები', image: 'სურათი',
};
const VERBS = {
  login: 'შესვლა', 'login-failed': 'წარუმატებელი შესვლა', 'password-change': 'პაროლის შეცვლა', 'confirm-failed': 'არასწორი პაროლი დადასტურებისას', create: 'დამატება', update: 'რედაქტირება', delete: 'წაშლა', export: 'ექსპორტი', reorder: 'გადალაგება',
  upload: 'ატვირთვა', moderate: 'მოდერაცია', 'status-update': 'სტატუსის შეცვლა', 'role-update': 'როლის შეცვლა', 'role-assign': 'როლის მინიჭება', 'password-reset': 'პაროლის განულება', 'password-expire': 'პაროლის შეცვლის მოთხოვნა', 'sessions-revoke': 'სესიების დასრულება',
  'mfa-enroll-started': '2FA-ს ჩართვა დაიწყო', 'mfa-enable': '2FA ჩაირთო', 'mfa-verify': 'კოდი დადასტურდა', 'mfa-failed': 'არასწორი კოდი', 'mfa-recovery': 'აღდგენის კოდი გამოყენებულია', 'mfa-recovery-codes': 'ახალი აღდგენის კოდები',
  reorder: 'თანმიმდევრობა', 'home-reorder': 'თანმიმდევრობა მთავარ გვერდზე', seed: 'საწყისი კატეგორიების დამატება', 'mfa-reset-requested': '2FA-ს განულების მოთხოვნა', 'mfa-reset': '2FA-ს განულება', 'device-created': 'მოწყობილობა დამახსოვრდა', 'device-used': 'სანდო მოწყობილობა გამოყენებულია', 'device-revoke': 'მოწყობილობა გაუქმდა', 'device-revoke-all': 'ყველა მოწყობილობა გაუქმდა',
  grant: 'დაემატა', revoke: 'მოიხსნა', activate: 'გააქტიურება', deactivate: 'დეაქტივაცია', duplicate: 'დუბლირება', 'sku-generate': 'SKU-ს გენერაცია', 'sku-change': 'SKU-ს შეცვლა', 'import-validate': 'იმპორტის შემოწმება', 'import-execute': 'იმპორტი დაიწყო', 'import-finish': 'იმპორტი დასრულდა', 'import-rollback': 'იმპორტის გაუქმება', 'import-template': 'შაბლონის ჩამოტვირთვა', 'import-report': 'შეცდომების ანგარიში',
  'import-list': 'იმპორტის ისტორიის ნახვა', 'import-details': 'იმპორტის ნახვა', adjust: 'კორექტირება', repeat: 'განმეორებითი მოთხოვნა', 'tracking-update': 'აღრიცხვის რეჟიმი', 'threshold-update': 'ზღვრის შეცვლა', 'settings-update': 'საერთო ზღვარი', 'movement-list': 'ისტორიის ნახვა',
  'attribute-create': 'მახასიათებლის დამატება', 'attribute-update': 'მახასიათებლების შეცვლა', 'attribute-delete': 'მახასიათებლის წაშლა', 'attribute-activate': 'მახასიათებლის გააქტიურება', 'attribute-deactivate': 'მახასიათებლის გამორთვა', 'attribute-filters': 'ფილტრების პარამეტრები', 'attribute-cards': 'ბარათის პარამეტრები', 'attribute-inheritance': 'მემკვიდრეობითი პარამეტრები', 'attribute-seed': 'საწყისი მახასიათებლების დამატება',
  list: 'ნახვა', details: 'დეტალების ნახვა', 'admin-list': 'ნახვა', 'admin-details': 'დეტალების ნახვა', full: 'ნახვა',
};
/** product-update → „პროდუქტი: რედაქტირება" */
export const actionLabel = (action) => {
  const subject = Object.keys(SUBJECTS).find((s) => action === s || action.startsWith(`${s}-`));
  if (!subject) return action;
  return action === subject ? SUBJECTS[subject] : `${SUBJECTS[subject]}: ${VERBS[action.slice(subject.length + 1)] || action}`;
};
/** ფილტრი აუდიტის გვერდზე: მოქმედების დასაწყისი → დასახელება */
export const AUDIT_SUBJECTS = Object.fromEntries(Object.entries(SUBJECTS).filter(([key]) => !['role-permission', 'permission', 'admin-dashboard'].includes(key)).map(([key, label]) => [`${key}-`, label]));
export const CONFIRMATION = { password: 'პაროლი', password_mfa: 'პაროლი და Authenticator' };
export const RESULT = { success: ['შესრულდა', 'pill-success'], denied: ['უარყოფილია', 'pill-danger'], failed: ['ვერ შესრულდა', 'pill-warning'] };
