const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const { notFound, errorHandler } = require('./middleware/errorHandler');
const { noSqlGuard } = require('./middleware/security');
const { DIST, frontendHandler, robots, sitemap } = require('./services/seo');

const authRoutes = require('./routes/authRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const productRoutes = require('./routes/productRoutes');
const orderRoutes = require('./routes/orderRoutes');
const userRoutes = require('./routes/userRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const apiRoutes = require('./routes/apiRoutes');

const app = express();

// პროქსის უკან (nginx, Render ...) კლიენტის რეალური IP — საჭიროა მოთხოვნების ლიმიტებისთვის
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);

app.use(
  helmet({
    // SPA იყენებს Google Fonts/Identity-ს, გარე სურათებსა და ბანკის iframe-ს
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }, // Google-ით შესვლის ფანჯარა
    crossOriginResourcePolicy: { policy: 'cross-origin' }, // სურათები სხვა დომენზე განთავსებული frontend-ისთვის
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);
app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
    exposedHeaders: ['Retry-After'], // ფრონტენდი კითხულობს ხელახლა მოთხოვნამდე დარჩენილ დროს
  })
);
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
app.use(noSqlGuard);
if (!['production', 'test'].includes(process.env.NODE_ENV)) app.use(morgan('dev'));

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/robots.txt', robots);
app.get('/sitemap.xml', sitemap);

// მთავარი API — /api/<რესურსი>-<მოქმედება> (მაგ. POST /api/order-create)
app.use('/api', apiRoutes);

// ძველი მისამართები — მოძველებული, დროებით რჩება თავსებადობისთვის.
// /api/payments/callback და /api/payments/sandbox აქტიურად გამოიყენება (ბანკის შეტყობინებები).
const deprecated = (req, res, next) => {
  res.set('Deprecation', 'true');
  next();
};
app.use('/api/auth', deprecated, authRoutes);
app.use('/api/categories', deprecated, categoryRoutes);
app.use('/api/products', deprecated, productRoutes);
app.use('/api/orders', deprecated, orderRoutes);
app.use('/api/users', deprecated, userRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api', notFound);

if (process.env.SERVE_FRONTEND === 'true') {
  app.use('/assets', express.static(`${DIST}/assets`, { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(DIST, { index: false }));
  app.use(frontendHandler);
}

app.use(notFound);
app.use(errorHandler);

module.exports = app;
