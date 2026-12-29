const crypto = require('crypto');
const jwt = require('jsonwebtoken');

/*
 * კლიენტისა და თანამშრომლის ტოკენები კრიპტოგრაფიულად გამიჯნულია: სხვადასხვა გასაღები და სხვადასხვა audience.
 * ერთი აპლიკაციის ტოკენი მეორეში ვერასდროს გამოდგება.
 */
const CUSTOMER = 'arigato-store';
const STAFF = 'arigato-admin';
const ALGORITHMS = ['HS256'];

// STAFF_JWT_SECRET-ის გარეშე გასაღები JWT_SECRET-იდან ცალმხრივად გამოიყვანება — მაინც განსხვავებულია
const staffSecret = () => process.env.STAFF_JWT_SECRET || crypto.createHmac('sha256', process.env.JWT_SECRET).update('arigato-staff-jwt').digest('hex');

const signCustomerToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { audience: CUSTOMER, expiresIn: process.env.JWT_EXPIRES_IN || '7d' });
const verifyCustomerToken = (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ALGORITHMS });
  // განახლებამდე გაცემულ ტოკენს audience არ აქვს; ამ გასაღებით თანამშრომლის ტოკენი არასდროს იწერება
  if (decoded.aud !== undefined && decoded.aud !== CUSTOMER) throw new Error('wrong audience');
  return decoded;
};

const signStaffToken = (id, sid) => jwt.sign({ id, sid }, staffSecret(), { audience: STAFF, expiresIn: process.env.STAFF_JWT_EXPIRES_IN || '12h' });
const verifyStaffToken = (token) => jwt.verify(token, staffSecret(), { audience: STAFF, algorithms: ALGORITHMS });

/** გაშვებისას: გასაღებების დამთხვევა გამიჯვნას აუქმებს */
const assertTokenConfig = () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET არ არის მითითებული');
  if (process.env.STAFF_JWT_SECRET && process.env.STAFF_JWT_SECRET === process.env.JWT_SECRET) throw new Error('STAFF_JWT_SECRET და JWT_SECRET უნდა განსხვავდებოდეს');
  if (!process.env.STAFF_JWT_SECRET && process.env.NODE_ENV === 'production') console.warn('[auth] რეკომენდებულია ცალკე STAFF_JWT_SECRET');
};

module.exports = { signCustomerToken, verifyCustomerToken, signStaffToken, verifyStaffToken, assertTokenConfig };
