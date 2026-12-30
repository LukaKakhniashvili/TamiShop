const crypto = require('crypto');
const Order = require('../models/Order');
const { fulfillmentOf } = require('../constants/orderStatus');
const { httpError, isId } = require('../utils/helpers');

/*
 * სტუმრის შეკვეთაზე წვდომა: ტოკენი = HMAC(order id), საიდუმლო მხოლოდ სერვერზეა.
 * კლიენტი აგზავნის X-Order-Token ჰედერით; ბმულში (წერილი) — ?token=.
 */
const orderAccessToken = (orderId) =>
  crypto.createHmac('sha256', process.env.JWT_SECRET).update(`order-access:${orderId}`).digest('base64url');

const validToken = (orderId, token) => {
  const a = Buffer.from(orderAccessToken(orderId));
  const b = Buffer.from(String(token || ''));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** შეკვეთა მხოლოდ მფლობელისთვის (ანგარიში ან სტუმრის ტოკენი); სხვა შემთხვევაში 404 */
const loadAccessibleOrder = async (req, id) => {
  const order = isId(id) ? await Order.findById(id) : null;
  const allowed =
    order && (order.user ? req.user && String(order.user) === String(req.user._id) : validToken(order._id, req.get('X-Order-Token')));
  if (!allowed) throw httpError(404, 'შეკვეთა ვერ მოიძებნა');
  return order;
};

/**
 * შეკვეთა მომხმარებლისთვის: მხოლოდ მისთვის განკუთვნილი ველები. შიდა შენიშვნა, პასუხისმგებელი თანამშრომელი, მარაგი
 * და ბანკის სესიის იდენტიფიკატორი არ გადის; ძველი სტუმრის შეკვეთას ახლავს ტოკენი
 */
const customerOrder = (order) => {
  const { idempotencyKey, notifications, salesCounted, stockReserved, inventory, assignee, notes, fulfillment, payment = {}, __v, ...rest } = order.toObject ? order.toObject() : order;
  const { sessionId, transactionId, mode, refundRequired, ...publicPayment } = payment;
  const { internalNote, ...publicFulfillment } = fulfillment || {};
  return {
    ...rest,
    payment: { ...publicPayment, started: Boolean(sessionId) },
    fulfillment: { ...publicFulfillment, status: fulfillmentOf(order) },
    notes: (notes || []).filter((n) => n.visibility === 'customer').map(({ text, at }) => ({ text, at })),
    statusHistory: (rest.statusHistory || []).map(({ status, at }) => ({ status, at })),
    ...(order.user ? {} : { accessToken: orderAccessToken(order._id) }),
  };
};

module.exports = { orderAccessToken, loadAccessibleOrder, customerOrder };
