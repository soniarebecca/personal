function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.redirect('/login');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.userId || !req.session.isAdmin) {
    return res.redirect('/login');
  }
  next();
}

function loadUser(req, res, next) {
  if (req.session.userId) {
    const db = require('../db');
    const user = db.users.findById(req.session.userId);
    if (user) {
      res.locals.user = user;
      res.locals.isLoggedIn = true;
    } else {
      req.session.destroy();
      res.locals.isLoggedIn = false;
    }
  } else {
    res.locals.isLoggedIn = false;
  }
  res.locals.baseUrl = process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
  res.locals.stripeEnabled = !!process.env.STRIPE_PUBLISHABLE_KEY;
  next();
}

module.exports = { requireAuth, requireAdmin, loadUser };
