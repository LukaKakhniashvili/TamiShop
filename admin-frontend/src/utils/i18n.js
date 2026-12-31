import { useCallback, useSyncExternalStore } from 'react';

/*
 * პანელის ენა. როლების გვერდის ტექსტები აქვეა (TEXT); დანარჩენი ორენოვანი გვერდები წყვილს ადგილზე წერენ: tr('შენახვა', 'Save').
 */
const TEXT = {
  ka: {
    language: 'English', title: 'როლები და უფლებები', subtitle: 'რა შეუძლია თითოეულ თანამშრომელს პანელში', add: 'ახალი როლის დამატება',
    name: 'როლის დასახელება', nameEn: 'დასახელება ინგლისურად', nameEnHint: 'არასავალდებულო', key: 'იდენტიფიკატორი', keyHint: 'არასავალდებულო; ცარიელი - დასახელებიდან შეიქმნება. შემდეგ აღარ იცვლება', description: 'აღწერა',
    permissions: 'უფლებები', employees: 'თანამშრომლები', type: 'ტიპი', status: 'სტატუსი', created: 'შექმნილია', updated: 'შეცვლილია', actions: 'მოქმედება', by: (n) => `ავტორი: ${n}`,
    active: 'აქტიური', inactive: 'არააქტიური', system: 'სისტემური როლი', custom: 'დამატებული', protected: 'დაცული როლი', all: 'ყველა', search: 'ძიება', searchHint: 'დასახელება ან იდენტიფიკატორი...',
    empty: 'როლები ვერ მოიძებნა', view: 'ნახვა', edit: 'როლის რედაქტირება', duplicate: 'როლის დუბლირება', activate: 'როლის გააქტიურება', deactivate: 'როლის დეაქტივაცია', remove: 'როლის წაშლა',
    selectAll: 'ყველას მონიშვნა', clear: 'მონიშვნის გაუქმება', save: 'შენახვა', cancel: 'გაუქმება', back: 'ყველა როლი', info: 'როლის მონაცემები',
    protectedText: 'ადმინისტრატორს ყველა უფლება აქვს, მომავალში დამატებულიც. როლი არ იცვლება, არ ითიშება და არ იშლება.', readOnlyText: 'როლის შეცვლა მხოლოდ ადმინისტრატორს შეუძლია.',
    inactiveText: 'როლი არააქტიურია: მის თანამშრომლებს პანელზე წვდომა არ აქვთ.', newInactive: 'აქტიური როლი მაშინვე შეიძლება მიენიჭოს თანამშრომელს', noPermissions: 'ახალ როლს უფლებები არ აქვს, სანამ არ მონიშნავთ.',
    permissionSearch: 'უფლების ძიება...', expandAll: 'ყველას გაშლა', collapseAll: 'ყველას ჩაკეცვა', selected: (n, total) => `მონიშნულია ${n} / ${total}`, notFound: 'უფლება ვერ მოიძებნა',
    sensitive: 'მგრძნობიარე', security: 'უსაფრთხოება', adminOnly: 'მხოლოდ ადმინისტრატორი', requires: 'საჭიროებს', autoAdded: 'დაემატა საჭირო უფლებებიც',
    dependentsTitle: 'დამოკიდებული უფლებები', dependentsText: (names) => `ამ უფლების გარეშე ვერ იმუშავებს და ასევე მოიხსნება: ${names}`, dependentsConfirm: 'მოხსნა',
    unsaved: 'შეუნახავი ცვლილებები', unsavedText: 'გვერდის დატოვებისას ცვლილებები დაიკარგება.', leave: 'დატოვება', stay: 'დარჩენა', unsavedBar: 'ცვლილებები ჯერ არ შენახულა',
    saved: 'როლი შენახულია', createdDone: 'როლი დაემატა', duplicated: 'როლი დუბლირდა', duplicatedText: 'ახალი როლი არააქტიურია', activated: 'როლი გააქტიურდა', deactivated: 'როლი გაითიშა', removed: 'როლი წაიშალა',
    deactivateText: (name, n) => (n ? `„${name}": ${n} თანამშრომელი მაშინვე დაკარგავს წვდომას და სისტემიდან გამოვა. მინიჭება რჩება.` : `„${name}" არცერთ თანამშრომელს არ აქვს. ახალ მინიჭებაში აღარ გამოჩნდება.`),
    removeText: (name) => `ნამდვილად გსურთ „${name}"-ის წაშლა? აღდგენა პანელიდან შეუძლებელია.`, cannotRemove: 'წაშლა შეუძლებელია', assignedText: (n) => `როლი აქვს ${n} თანამშრომელს. ჯერ შეუცვალეთ მათ როლი.`, understood: 'გასაგებია',
    noEmployees: 'თანამშრომელი ჯერ არ არის', employeesHidden: (n) => `თანამშრომელი: ${n}`, reload: 'განახლება', stepUpWarning: 'ცვლილება მგრძნობიარე უფლებებს ეხება.',
    confirmTitle: 'მოქმედების დადასტურება', confirmText: 'ნამდვილად გსურთ ოპერაციის შესრულება?', confirm: 'დადასტურება', securityConfirmation: 'უსაფრთხოების დადასტურება',
    passwordReason: 'ოპერაციის შესასრულებლად შეიყვანეთ თქვენი პაროლი', mfaReason: 'ოპერაციის შესასრულებლად შეიყვანეთ თქვენი პაროლი და Authenticator-ის კოდი',
    currentPassword: 'მიმდინარე პაროლი', code: 'Authenticator-ის კოდი', codeOrRecovery: 'Authenticator-ის ან აღდგენის კოდი', codeHint: 'ყოველი კოდი ერთხელ მიიღება; თუ ახლახან გამოიყენეთ, დაელოდეთ შემდეგს.', accessDenied: 'წვდომა შეზღუდულია', accessDeniedText: 'ამ განყოფილებისთვის საკმარისი უფლება არ გაქვთ. მიმართეთ ადმინისტრატორს.', goToAllowed: 'ხელმისაწვდომ გვერდზე გადასვლა',
  },
  en: {
    language: 'ქართული', title: 'Roles & Permissions', subtitle: 'What each employee can do in the panel', add: 'Add Role',
    name: 'Role name', nameEn: 'English name', nameEnHint: 'Optional', key: 'Identifier', keyHint: 'Optional; generated from the name when empty. Cannot be changed later', description: 'Description',
    permissions: 'Permissions', employees: 'Employees', type: 'Type', status: 'Status', created: 'Created', updated: 'Modified', actions: 'Actions', by: (n) => `By ${n}`,
    active: 'Active', inactive: 'Inactive', system: 'System', custom: 'Custom', protected: 'Protected role', all: 'All', search: 'Search', searchHint: 'Name or identifier...',
    empty: 'No roles found', view: 'View', edit: 'Edit role', duplicate: 'Duplicate role', activate: 'Activate role', deactivate: 'Deactivate role', remove: 'Delete role',
    selectAll: 'Select all', clear: 'Clear all', save: 'Save', cancel: 'Cancel', back: 'All roles', info: 'Role details',
    protectedText: 'The Administrator has every permission, including ones added later. This role cannot be changed, deactivated or deleted.', readOnlyText: 'Only an Administrator can change roles.',
    inactiveText: 'This role is inactive: its employees have no access to the panel.', newInactive: 'An active role can be assigned right away', noPermissions: 'A new role has no permissions until you select them.',
    permissionSearch: 'Search permissions...', expandAll: 'Expand all', collapseAll: 'Collapse all', selected: (n, total) => `${n} of ${total} selected`, notFound: 'No matching permission',
    sensitive: 'Sensitive', security: 'Security', adminOnly: 'Administrator only', requires: 'Requires', autoAdded: 'Required permissions were added too',
    dependentsTitle: 'Dependent permissions', dependentsText: (names) => `These do not work without it and will be removed too: ${names}`, dependentsConfirm: 'Remove',
    unsaved: 'Unsaved changes', unsavedText: 'Your changes will be lost if you leave this page.', leave: 'Leave', stay: 'Stay', unsavedBar: 'You have unsaved changes',
    saved: 'Role saved', createdDone: 'Role added', duplicated: 'Role duplicated', duplicatedText: 'The new role is inactive', activated: 'Role activated', deactivated: 'Role deactivated', removed: 'Role deleted',
    deactivateText: (name, n) => (n ? `"${name}": ${n} employee(s) will lose access and be signed out immediately. Their assignment is kept.` : `No employee has "${name}". It will no longer be offered for assignment.`),
    removeText: (name) => `Delete "${name}"? It cannot be restored from the panel.`, cannotRemove: 'Cannot delete', assignedText: (n) => `${n} employee(s) have this role. Change their role first.`, understood: 'OK',
    noEmployees: 'No employees yet', employeesHidden: (n) => `Employees: ${n}`, reload: 'Reload', stepUpWarning: 'This change affects sensitive permissions.',
    confirmTitle: 'Confirm action', confirmText: 'Are you sure you want to do this?', confirm: 'Confirm', securityConfirmation: 'Security confirmation',
    passwordReason: 'Enter your password to continue', mfaReason: 'Enter your password and Authenticator code to continue',
    currentPassword: 'Current password', code: 'Authenticator code', codeOrRecovery: 'Authenticator or recovery code', codeHint: 'Each code works once; if you just used one, wait for the next.', accessDenied: 'Access denied', accessDeniedText: 'You do not have permission to open this section. Contact an Administrator.', goToAllowed: 'Go to an available page',
  },
};

const KEY = 'arigato_admin_lang';
const listeners = new Set();
let lang = 'ka';
try {
  if (localStorage.getItem(KEY) === 'en') lang = 'en';
} catch {
  /* localStorage მიუწვდომელია */
}
document.documentElement.lang = lang;
/** როლების გვერდისა და დადასტურების ფანჯრის ტექსტი; ენის გარეშე - პანელის მიმდინარე ენაზე */
export const textFor = (language = lang) => TEXT[language] || TEXT.ka;
/* სერვერის შეტყობინება ქართულად მოდის; ინგლისურ რეჟიმში ითარგმნება serverMessages.js-ით, უცნობი ტექსტი უცვლელი რჩება */
let messages = {};
let patterns = [];
const loadMessages = () =>
  import('./serverMessages.js').then((m) => {
    messages = m.default;
    patterns = Object.entries(messages)
      .filter(([ka]) => /\{\d\}/.test(ka))
      .map(([ka, en]) => {
        const parts = ka.split(/\{\d\}/);
        return { en, order: ka.match(/\{\d\}/g), size: parts.join('').length, regex: new RegExp(`^${parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([^]*?)')}$`) };
      })
      .sort((a, b) => b.size - a.size); // ყველაზე ზუსტი ნიმუში პირველი
  }, () => {});
if (lang === 'en') loadMessages();

export const serverText = (text) => {
  if (lang !== 'en' || !text) return text;
  if (messages[text]) return messages[text];
  for (const { en, order, regex } of patterns) {
    const found = regex.exec(text);
    if (found) return en.replace(/\{\d\}/g, (slot) => serverText(found[order.indexOf(slot) + 1]));
  }
  return text;
};

const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const useLanguage = () => {
  const current = useSyncExternalStore(subscribe, () => lang);
  const toggle = useCallback(() => {
    lang = lang === 'ka' ? 'en' : 'ka';
    document.documentElement.lang = lang;
    if (lang === 'en') loadMessages();
    try {
      localStorage.setItem(KEY, lang);
    } catch {
      /* მხოლოდ გვერდის განახლებამდე */
    }
    listeners.forEach((fn) => fn());
  }, []);
  return { lang: current, t: TEXT[current], toggle };
};
/** ტექსტი პანელის მიმდინარე ენაზე. კომპონენტი, რომელიც ენის შეცვლას უნდა გამოეხმაუროს, useTr()-ს იძახებს */
export const tr = (ka, en) => (lang === 'en' ? en : ka);
export const useTr = () => ({ lang: useLanguage().lang, tr });
/** { გასაღები: [ka, en] } → { გასაღები: ტექსტი მიმდინარე ენაზე } */
export const bilingual = (pairs) => Object.defineProperties({}, Object.fromEntries(Object.entries(pairs).map(([key, [ka, en]]) => [key, { enumerable: true, get: () => tr(ka, en) }])));
/** ჩანაწერის ველი (name / nameEn) არჩეულ ენაზე; თარგმანის გარეშე — ქართული */
export const localized = (item, field) => (lang === 'en' && item?.[`${field}En`]) || item?.[field] || '';
/** როლის დასახელება არჩეულ ენაზე */
export const roleName = (role, language = lang) => (role ? (language === 'en' && role.nameEn) || role.name : '-');
