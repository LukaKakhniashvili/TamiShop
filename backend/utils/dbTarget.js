/*
 * სკრიპტების დაცვა არასწორი ბაზისგან: ჩაწერა მხოლოდ მაშინ, როცა ბაზის სახელი აშკარად დადასტურებულია
 * (--confirm-db=<სახელი>). TamiShop-ის ბაზაში ჩაწერა აკრძალულია; გამონაკლისია მხოლოდ სკრიპტი, რომელიც ზუსტ
 * სახელს authorizedDb-ით თავად უთითებს (copyStaffToShared.js, migrateLegacy.js, migrateRoles.js, migrateCatalog.js, seedCategories.js, seedAttributes.js, reindexSearch.js, resetStaffMfa.js, migrateCommerce.js, migrateBusiness.js) — დადასტურება მასაც სჭირდება.
 */
const confirmWriteTarget = (connection, args = process.argv, { authorizedDb } = {}) => {
  const name = connection.db.databaseName;
  if (/tami/i.test(name) && name !== authorizedDb) throw new Error(`"${name}" TamiShop-ის ბაზაა — ჩაწერა აკრძალულია. შეამოწმეთ MONGO_URI.`);
  const confirmed = args.find((a) => a.startsWith('--confirm-db='))?.slice('--confirm-db='.length);
  if (confirmed !== name) throw new Error(`დაადასტურეთ ბაზა: --confirm-db=${name} (სერვერი: ${connection.host})`);
};

module.exports = { confirmWriteTarget };
