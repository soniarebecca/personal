const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const db = require('../db');

// Public bio page
router.get('/:slug', (req, res) => {
  const page = db.pages.findBySlug(req.params.slug);

  if (!page || !page.is_published) {
    return res.status(404).render('404', { title: 'Page Not Found' });
  }

  const user = db.users.findById(page.user_id);
  const pageLinks = db.links.findByPage(page.id).filter(l => l.is_active);

  // Record page view
  const ipHash = crypto.createHash('sha256').update(req.ip || '').digest('hex').substring(0, 16);
  db.analytics.recordPageView(page.id, req.get('Referer') || '', req.get('User-Agent') || '', ipHash);

  res.render('biopage', {
    title: page.title,
    page,
    links: pageLinks,
    owner: user,
    layout: false // No layout for public pages
  });
});

// Link click tracking
router.get('/:slug/click/:linkId', (req, res) => {
  const page = db.pages.findBySlug(req.params.slug);
  if (!page) return res.status(404).send('Not found');

  const link = db.links.findById(req.params.linkId);
  if (!link || link.page_id !== page.id) return res.status(404).send('Not found');

  const ipHash = crypto.createHash('sha256').update(req.ip || '').digest('hex').substring(0, 16);
  db.analytics.recordClick(link.id, page.id, req.get('Referer') || '', req.get('User-Agent') || '', ipHash);

  res.redirect(link.url);
});

module.exports = router;
