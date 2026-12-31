const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');

const { notFound, errorHandler } = require('./middleware/errorHandler');
const { customerGate } = require('./middleware/accessGate');
const { allowedOrigins, noSqlGuard } = require('./middleware/security');
const { requestLog } = require('./middleware/requestLog');
const { parseTrustProxy } = require('./utils/proxy');
const { DIST, frontendHandler, robots, sitemap } = require('./services/seo');

const authRoutes = require('./routes/authRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const productRoutes = require('./routes/productRoutes');
const orderRoutes = require('./routes/orderRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const apiRoutes = require('./routes/apiRoutes');

const app = express();

// პროქსის უკან (nginx, Render ...) კლიენტის რეალური IP — საჭიროა მოთხოვნების ლიმიტებისთვის
const proxy = parseTrustProxy(process.env.TRUST_PROXY);
if (proxy.error) console.warn(`[security] TRUST_PROXY არასწორია (${proxy.error}) და არ გამოიყენება`);
app.set('trust proxy', proxy.value);
app.use(requestLog);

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
    // მაღაზია და პანელი ცალკე საიტებია. CORS მხოლოდ ბრაუზერს ზღუდავს — უფლებას ყოველთვის ტოკენი ამოწმებს
    origin: allowedOrigins(),
    credentials: true,
    // ხელახლა მოთხოვნამდე დარჩენილი დრო; ექსპორტის ფაილის სახელი
    exposedHeaders: ['Retry-After', 'Content-Disposition', 'X-Request-Id'],
  })
);
app.use(compression());
// ბანკის ხელმოწერა უცვლელ სხეულზე მოწმდება (paymentController.paymentCallback)
app.use(express.json({ limit: '10mb', verify: (req, res, buffer) => { if (req.originalUrl.startsWith('/api/payments/callback/')) req.rawBody = buffer; } }));
app.use(cookieParser());
app.use(noSqlGuard);
// მოთხოვნების ლოგში ელ. ფოსტა და ტოკენი არ იწერება
morgan.token('url', (req) => (req.originalUrl || req.url).replace(/([?&](?:email|token)=)[^&]*/gi, '$1***'));
if (!['production', 'test'].includes(process.env.NODE_ENV)) app.use(morgan('dev'));

// საჯარო: მხოლოდ ცოცხალია თუ არა. ?ready=1 — ბაზაც ხელმისაწვდომია. დეტალები: GET /api/system-health (system.view)
app.get('/api/health', (req, res) => {
  const ready = req.query.ready === undefined || mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ status: ready ? 'ok' : 'unavailable' });
});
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
app.use('/api/auth', deprecated, customerGate, authRoutes);
app.use('/api/categories', deprecated, customerGate, categoryRoutes);
app.use('/api/products', deprecated, customerGate, productRoutes);
app.use('/api/orders', deprecated, customerGate, orderRoutes);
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
