// როლების სახელები დინამიურ როლებამდე (staff_users.role). მხოლოდ ერთჯერადი სკრიპტებისთვის: migrateStaff, importStaff, migrateRoles.
// წვდომას ეს ველი არ განსაზღვრავს — იხ. services/staffAccess.js
const LEGACY_ROLES = ['admin', 'manager'];

module.exports = { LEGACY_ROLES };
