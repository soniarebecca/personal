const express = require('express');
const router = express.Router();
const db = require('../db');

router.get('/login', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  res.render('login', { title: 'Log In', error: null });
});

router.post('/login', (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.render('login', { title: 'Log In', error: 'Email and password are required.' });
  }

  const user = db.users.findByEmail(email);
  if (!user || !db.users.verifyPassword(user, password)) {
    return res.render('login', { title: 'Log In', error: 'Invalid email or password.' });
  }

  req.session.userId = user.id;
  req.session.isAdmin = !!user.is_admin;
  res.redirect('/dashboard');
});

router.get('/register', (req, res) => {
  if (req.session.userId) return res.redirect('/dashboard');
  res.render('register', { title: 'Sign Up', error: null });
});

router.post('/register', (req, res) => {
  const { email, password, username, display_name } = req.body;

  if (!email || !password || !username) {
    return res.render('register', { title: 'Sign Up', error: 'All fields are required.' });
  }

  if (password.length < 8) {
    return res.render('register', { title: 'Sign Up', error: 'Password must be at least 8 characters.' });
  }

  if (!/^[a-zA-Z0-9_-]+$/.test(username)) {
    return res.render('register', { title: 'Sign Up', error: 'Username can only contain letters, numbers, hyphens, and underscores.' });
  }

  if (username.length < 3 || username.length > 30) {
    return res.render('register', { title: 'Sign Up', error: 'Username must be 3-30 characters.' });
  }

  const reserved = ['admin', 'dashboard', 'login', 'register', 'logout', 'api', 'billing', 'settings', 'help', 'about', 'pricing', 'terms', 'privacy'];
  if (reserved.includes(username.toLowerCase())) {
    return res.render('register', { title: 'Sign Up', error: 'That username is reserved.' });
  }

  if (db.users.findByEmail(email)) {
    return res.render('register', { title: 'Sign Up', error: 'An account with that email already exists.' });
  }

  if (db.users.findByUsername(username)) {
    return res.render('register', { title: 'Sign Up', error: 'That username is taken.' });
  }

  try {
    const user = db.users.create(email, password, username, display_name);
    // Auto-create first page with username as slug
    db.pages.create(user.id, username, `${user.display_name}'s Links`);

    req.session.userId = user.id;
    req.session.isAdmin = !!user.is_admin;
    res.redirect('/dashboard');
  } catch (err) {
    console.error('Registration error:', err);
    res.render('register', { title: 'Sign Up', error: 'Something went wrong. Please try again.' });
  }
});

router.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

module.exports = router;
