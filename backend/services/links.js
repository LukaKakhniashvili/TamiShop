const { orderAccessToken } = require('./orderAccess');

const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');
/** შეკვეთის გვერდის ბმული; ძველი სტუმრის შეკვეთისთვის შეიცავს წვდომის ტოკენს */
const orderUrl = (order) => `${clientUrl()}/order/${order._id}${order.user ? '' : `?token=${orderAccessToken(order._id)}`}`;

module.exports = { clientUrl, orderUrl };
