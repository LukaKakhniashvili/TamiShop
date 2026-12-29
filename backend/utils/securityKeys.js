// გასაღებების შექმნა. ბაზას და .env-ს არ ეხება; შედეგი მხოლოდ ტერმინალში იბეჭდება — რეპოზიტორიაში არ შეინახოთ.
//
//   npm run access:hash                  წვდომის კოდის შეყვანა (დამალულად) → APP_ACCESS_CODE_HASH
//   npm run access:hash -- --generate    შემთხვევითი კოდი და მისი ჰეში
//   npm run mfa:key                      STAFF_MFA_ENCRYPTION_KEY
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { askHidden } = require('./askHidden');

const COST = 12;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const generateCode = () => [0, 1, 2].map(() => [...crypto.randomBytes(4)].map((b) => ALPHABET[b % 32]).join('')).join('-');

const hashAccessCode = async (code) => {
  if (typeof code !== 'string' || code.length < 8) throw new Error('კოდი მინიმუმ 8 სიმბოლო უნდა იყოს');
  if (Buffer.byteLength(code) > 72) throw new Error('კოდი ძალიან გრძელია (მაქსიმუმ 72 ბაიტი)');
  if (code !== code.trim()) throw new Error('კოდი გამოტოვებით არ უნდა იწყებოდეს ან მთავრდებოდეს');
  return bcrypt.hash(code, COST);
};
const generateMfaKey = () => crypto.randomBytes(32).toString('hex');

const main = async ([command, ...args]) => {
  if (command === 'mfa-key') {
    console.log(`STAFF_MFA_ENCRYPTION_KEY=${generateMfaKey()}`);
    console.log('შეინახეთ უსაფრთხოდ: გასაღების დაკარგვის ან შეცვლის შემდეგ ყველა თანამშრომელს authenticator-ის ხელახლა ჩართვა დასჭირდება.');
    return;
  }
  if (command !== 'access-hash') throw new Error('გამოიყენეთ: npm run access:hash ან npm run mfa:key');
  let code;
  if (args.includes('--generate')) {
    code = generateCode();
    console.log(`წვდომის კოდი (მხოლოდ ახლა ჩანს): ${code}`);
  } else {
    if (!process.stdin.isTTY) throw new Error('გაუშვით ტერმინალში ან გამოიყენეთ --generate');
    code = await askHidden('წვდომის კოდი: ');
    if (code !== (await askHidden('გაიმეორეთ კოდი: '))) throw new Error('კოდები არ ემთხვევა');
  }
  console.log(`APP_ACCESS_CODE_HASH=${await hashAccessCode(code)}`);
};

if (require.main === module) {
  main(process.argv.slice(2)).catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}

module.exports = { generateCode, hashAccessCode, generateMfaKey };
