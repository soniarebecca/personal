const express = require('express');
const router = express.Router();
const db = require('../db');
const { requireAuth } = require('../middleware/auth');

router.use(requireAuth);

router.get('/', (req, res) => {
  const user = res.locals.user;
  const userPages = db.pages.findByUser(user.id);

  const pagesWithStats = userPages.map(page => {
    const stats = db.analytics.getPageStats(page.id, 30);
    const linkCount = db.links.countByPage(page.id);
    return { ...page, stats, linkCount };
  });

  const limits = getPlanLimits(user.plan);
  res.render('dashboard', {
    title: 'Dashboard',
    pages: pagesWithStats,
    limits,
    flash: req.query.msg || null
  });
});

router.post('/pages/new', (req, res) => {
  const user = res.locals.user;
  const pageCount = db.pages.countByUser(user.id);
  const limits = getPlanLimits(user.plan);

  if (pageCount >= limits.maxPages) {
    return res.redirect('/dashboard?msg=upgrade');
  }

  let { slug, title } = req.body;
  slug = (slug || '').toLowerCase().replace(/[^a-z0-9_-]/g, '');

  if (!slug || slug.length < 2) {
    return res.redirect('/dashboard?msg=invalid-slug');
  }

  const reserved = ['admin', 'dashboard', 'login', 'register', 'logout', 'api', 'billing', 'settings', 'help', 'about', 'pricing', 'terms', 'privacy'];
  if (reserved.includes(slug)) {
    return res.redirect('/dashboard?msg=reserved-slug');
  }

  if (db.pages.findBySlug(slug)) {
    return res.redirect('/dashboard?msg=slug-taken');
  }

  const page = db.pages.create(user.id, slug, title || 'My Page');
  res.redirect(`/dashboard/edit/${page.id}`);
});

router.get('/edit/:pageId', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);

  if (!page || page.user_id !== user.id) {
    return res.redirect('/dashboard');
  }

  const pageLinks = db.links.findByPage(page.id);
  const limits = getPlanLimits(user.plan);

  res.render('editor', {
    title: `Edit - ${page.title}`,
    page,
    links: pageLinks,
    limits,
    themes: getThemes(),
    flash: req.query.msg || null
  });
});

router.post('/edit/:pageId', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);

  if (!page || page.user_id !== user.id) {
    return res.redirect('/dashboard');
  }

  const { title, bio, theme, custom_css, is_published } = req.body;
  const limits = getPlanLimits(user.plan);

  const updateData = {
    title: title || page.title,
    bio: (bio || '').substring(0, 500),
    theme: theme || page.theme,
    is_published: is_published === 'on' ? 1 : 0
  };

  if (user.plan === 'pro' && custom_css !== undefined) {
    updateData.custom_css = custom_css.substring(0, 5000);
  }

  db.pages.update(page.id, updateData);
  res.redirect(`/dashboard/edit/${page.id}?msg=saved`);
});

router.post('/edit/:pageId/avatar', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);
  if (!page || page.user_id !== user.id) return res.redirect('/dashboard');

  const { avatar_url } = req.body;
  db.pages.update(page.id, { avatar_url: avatar_url || '' });
  res.redirect(`/dashboard/edit/${page.id}?msg=saved`);
});

router.post('/edit/:pageId/links/add', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);
  if (!page || page.user_id !== user.id) return res.redirect('/dashboard');

  const limits = getPlanLimits(user.plan);
  const linkCount = db.links.countByPage(page.id);

  if (linkCount >= limits.maxLinks) {
    return res.redirect(`/dashboard/edit/${page.id}?msg=link-limit`);
  }

  let { title, url, icon } = req.body;
  if (!title || !url) {
    return res.redirect(`/dashboard/edit/${page.id}?msg=missing-fields`);
  }

  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }

  db.links.create(page.id, title, url, icon);
  res.redirect(`/dashboard/edit/${page.id}?msg=link-added`);
});

router.post('/edit/:pageId/links/:linkId/update', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);
  if (!page || page.user_id !== user.id) return res.redirect('/dashboard');

  const link = db.links.findById(req.params.linkId);
  if (!link || link.page_id !== page.id) {
    return res.redirect(`/dashboard/edit/${page.id}`);
  }

  let { title, url, icon, is_active } = req.body;
  if (!url.startsWith('http://') && !url.startsWith('https://')) {
    url = 'https://' + url;
  }

  db.links.update(link.id, {
    title: title || link.title,
    url: url || link.url,
    icon: icon !== undefined ? icon : link.icon,
    is_active: is_active === 'on' ? 1 : 0
  });

  res.redirect(`/dashboard/edit/${page.id}?msg=saved`);
});

router.post('/edit/:pageId/links/:linkId/delete', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);
  if (!page || page.user_id !== user.id) return res.redirect('/dashboard');

  db.links.delete(req.params.linkId);
  res.redirect(`/dashboard/edit/${page.id}?msg=link-deleted`);
});

router.post('/edit/:pageId/links/reorder', express.json(), (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);
  if (!page || page.user_id !== user.id) return res.status(403).json({ error: 'Forbidden' });

  const { linkIds } = req.body;
  if (Array.isArray(linkIds)) {
    db.links.reorder(page.id, linkIds);
  }
  res.json({ ok: true });
});

router.post('/pages/:pageId/delete', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);
  if (!page || page.user_id !== user.id) return res.redirect('/dashboard');

  db.pages.delete(page.id);
  res.redirect('/dashboard?msg=page-deleted');
});

router.get('/analytics/:pageId', (req, res) => {
  const user = res.locals.user;
  const page = db.pages.findById(req.params.pageId);

  if (!page || page.user_id !== user.id) {
    return res.redirect('/dashboard');
  }

  if (user.plan !== 'pro') {
    return res.redirect('/billing?msg=upgrade-analytics');
  }

  const days = parseInt(req.query.days) || 30;
  const stats = db.analytics.getPageStats(page.id, days);

  res.render('analytics', {
    title: `Analytics - ${page.title}`,
    page,
    stats,
    days
  });
});

router.get('/settings', (req, res) => {
  const user = res.locals.user;
  res.render('settings', {
    title: 'Account Settings',
    flash: req.query.msg || null
  });
});

router.post('/settings', (req, res) => {
  const user = res.locals.user;
  const { display_name } = req.body;
  db.users.updateProfile(user.id, display_name || user.display_name);
  res.redirect('/dashboard/settings?msg=saved');
});

function getPlanLimits(plan) {
  if (plan === 'pro') {
    return { maxPages: 50, maxLinks: 100, analytics: true, customCss: true, themes: 'all' };
  }
  return { maxPages: 1, maxLinks: 5, analytics: false, customCss: false, themes: 'basic' };
}

function getThemes() {
  return [
    { id: 'minimal', name: 'Minimal', pro: false },
    { id: 'dark', name: 'Dark Mode', pro: false },
    { id: 'gradient', name: 'Gradient', pro: false },
    { id: 'ocean', name: 'Ocean', pro: true },
    { id: 'sunset', name: 'Sunset', pro: true },
    { id: 'forest', name: 'Forest', pro: true },
    { id: 'neon', name: 'Neon', pro: true },
    { id: 'pastel', name: 'Pastel', pro: true },
  ];
}

module.exports = router;
module.exports.getPlanLimits = getPlanLimits;
module.exports.getThemes = getThemes;
