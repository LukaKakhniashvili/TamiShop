const crypto = require('crypto');

/** <პრეფიქსი>-YYMMDD-XXXXXX თბილისის თარიღით; უნიკალურობას ინდექსი იცავს */
const documentNumber = (prefix, length = 6) => {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tbilisi', dateStyle: 'short' }).format(new Date()).slice(2).replace(/-/g, '');
  return `${prefix}-${date}-${crypto.randomBytes(4).toString('hex').toUpperCase().slice(0, length)}`;
};
module.exports = { documentNumber };
