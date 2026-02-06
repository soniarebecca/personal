require('dotenv').config();

const express = require('express');
const session = require('express-session');
const SQLiteStore = require('connect-sqlite3')(session);
const expressLayouts = require('express-ejs-layouts');
const path = require('path');
const db = require('./db');

// Initialize database
db.initialize();

const app = express();
const PORT = process.env.PORT || 3000;

// View engine
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(expressLayouts);
app.set('layout', 'layout');

// Middleware
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

// Session
const dataDir = path.join(__dirname, 'data');
const fs = require('fs');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

app.use(session({
  store: new SQLiteStore({ dir: dataDir, db: 'sessions.db' }),
  secret: process.env.SESSION_SECRET || 'linkpal-dev-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production'
  }
}));

// Load user middleware
const { loadUser } = require('./middleware/auth');
app.use(loadUser);

// Stripe webhook needs raw body - mount before json parser on other routes
const billingRoutes = require('./routes/billing');
app.use('/billing', billingRoutes);

// Routes
const authRoutes = require('./routes/auth');
const dashboardRoutes = require('./routes/dashboard');
const adminRoutes = require('./routes/admin');
const publicRoutes = require('./routes/public');

app.use('/', authRoutes);
app.use('/dashboard', dashboardRoutes);
app.use('/admin', adminRoutes);

// Landing page
app.get('/', (req, res) => {
  if (req.session.userId) {
    return res.redirect('/dashboard');
  }
  res.render('landing', { title: 'Your Links, One Page' });
});

// Public pages - must be last (catch-all for /:slug)
app.use('/', publicRoutes);

// 404
app.use((req, res) => {
  res.status(404).render('404', { title: 'Not Found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).send('Something went wrong. Please try again.');
});

app.listen(PORT, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════════╗');
  console.log('  ║                                          ║');
  console.log('  ║   LinkPal is running!                    ║');
  console.log(`  ║   http://localhost:${PORT}                  ║`);
  console.log('  ║                                          ║');
  console.log('  ║   Press Ctrl+C to stop                   ║');
  console.log('  ║                                          ║');
  console.log('  ╚══════════════════════════════════════════╝');
  console.log('');
  if (!process.env.STRIPE_SECRET_KEY) {
    console.log('  Note: Stripe is not configured. Payments are disabled.');
    console.log('  Add STRIPE_SECRET_KEY to .env to enable billing.');
    console.log('');
  }
});
