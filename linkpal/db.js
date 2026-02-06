const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');

const DB_PATH = path.join(__dirname, 'data', 'linkpal.db');

let db;

function getDb() {
  if (!db) {
    const fs = require('fs');
    const dataDir = path.join(__dirname, 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}

function initialize() {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT DEFAULT '',
      plan TEXT DEFAULT 'free' CHECK(plan IN ('free', 'pro')),
      is_admin INTEGER DEFAULT 0,
      stripe_customer_id TEXT,
      stripe_subscription_id TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      title TEXT DEFAULT 'My Page',
      bio TEXT DEFAULT '',
      avatar_url TEXT DEFAULT '',
      theme TEXT DEFAULT 'minimal',
      custom_css TEXT DEFAULT '',
      is_published INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS links (
      id TEXT PRIMARY KEY,
      page_id TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      icon TEXT DEFAULT '',
      position INTEGER DEFAULT 0,
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS clicks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      link_id TEXT,
      page_id TEXT NOT NULL,
      referrer TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      ip_hash TEXT DEFAULT '',
      clicked_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS page_views (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      page_id TEXT NOT NULL,
      referrer TEXT DEFAULT '',
      user_agent TEXT DEFAULT '',
      ip_hash TEXT DEFAULT '',
      viewed_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (page_id) REFERENCES pages(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_pages_user ON pages(user_id);
    CREATE INDEX IF NOT EXISTS idx_pages_slug ON pages(slug);
    CREATE INDEX IF NOT EXISTS idx_links_page ON links(page_id);
    CREATE INDEX IF NOT EXISTS idx_clicks_page ON clicks(page_id);
    CREATE INDEX IF NOT EXISTS idx_clicks_date ON clicks(clicked_at);
    CREATE INDEX IF NOT EXISTS idx_pageviews_page ON page_views(page_id);
    CREATE INDEX IF NOT EXISTS idx_pageviews_date ON page_views(viewed_at);
  `);

  return db;
}

// User operations
const users = {
  create(email, password, username, displayName) {
    const db = getDb();
    const id = uuidv4();
    const hash = bcrypt.hashSync(password, 12);
    const isAdmin = process.env.ADMIN_EMAIL && email.toLowerCase() === process.env.ADMIN_EMAIL.toLowerCase() ? 1 : 0;
    const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
    const admin = userCount === 0 ? 1 : isAdmin;

    db.prepare(`
      INSERT INTO users (id, email, password_hash, username, display_name, is_admin)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, email.toLowerCase(), hash, username.toLowerCase(), displayName || username, admin);

    return this.findById(id);
  },

  findById(id) {
    return getDb().prepare('SELECT * FROM users WHERE id = ?').get(id);
  },

  findByEmail(email) {
    return getDb().prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase());
  },

  findByUsername(username) {
    return getDb().prepare('SELECT * FROM users WHERE username = ?').get(username.toLowerCase());
  },

  verifyPassword(user, password) {
    return bcrypt.compareSync(password, user.password_hash);
  },

  updatePlan(userId, plan, stripeCustomerId, stripeSubscriptionId) {
    getDb().prepare(`
      UPDATE users SET plan = ?, stripe_customer_id = ?, stripe_subscription_id = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(plan, stripeCustomerId, stripeSubscriptionId, userId);
  },

  updateProfile(userId, displayName) {
    getDb().prepare(`
      UPDATE users SET display_name = ?, updated_at = datetime('now') WHERE id = ?
    `).run(displayName, userId);
  },

  getAll() {
    return getDb().prepare('SELECT id, email, username, display_name, plan, is_admin, created_at FROM users ORDER BY created_at DESC').all();
  },

  getStats() {
    const db = getDb();
    const total = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
    const pro = db.prepare("SELECT COUNT(*) as count FROM users WHERE plan = 'pro'").get().count;
    const today = db.prepare("SELECT COUNT(*) as count FROM users WHERE date(created_at) = date('now')").get().count;
    return { total, pro, free: total - pro, today };
  }
};

// Page operations
const pages = {
  create(userId, slug, title) {
    const db = getDb();
    const id = uuidv4();
    db.prepare(`
      INSERT INTO pages (id, user_id, slug, title) VALUES (?, ?, ?, ?)
    `).run(id, userId, slug.toLowerCase(), title || 'My Page');
    return this.findById(id);
  },

  findById(id) {
    return getDb().prepare('SELECT * FROM pages WHERE id = ?').get(id);
  },

  findBySlug(slug) {
    return getDb().prepare('SELECT * FROM pages WHERE slug = ?').get(slug.toLowerCase());
  },

  findByUser(userId) {
    return getDb().prepare('SELECT * FROM pages WHERE user_id = ? ORDER BY created_at DESC').all(userId);
  },

  countByUser(userId) {
    return getDb().prepare('SELECT COUNT(*) as count FROM pages WHERE user_id = ?').get(userId).count;
  },

  update(pageId, data) {
    const fields = [];
    const values = [];
    for (const [key, value] of Object.entries(data)) {
      if (['title', 'bio', 'avatar_url', 'theme', 'custom_css', 'is_published', 'slug'].includes(key)) {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    }
    if (fields.length === 0) return;
    fields.push("updated_at = datetime('now')");
    values.push(pageId);
    getDb().prepare(`UPDATE pages SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  },

  delete(pageId) {
    getDb().prepare('DELETE FROM pages WHERE id = ?').run(pageId);
  },

  getAll() {
    return getDb().prepare(`
      SELECT p.*, u.username, u.email FROM pages p
      JOIN users u ON p.user_id = u.id
      ORDER BY p.created_at DESC
    `).all();
  }
};

// Link operations
const links = {
  create(pageId, title, url, icon, position) {
    const db = getDb();
    const id = uuidv4();
    if (position === undefined) {
      const max = db.prepare('SELECT MAX(position) as max FROM links WHERE page_id = ?').get(pageId);
      position = (max.max || 0) + 1;
    }
    db.prepare(`
      INSERT INTO links (id, page_id, title, url, icon, position) VALUES (?, ?, ?, ?, ?, ?)
    `).run(id, pageId, title, url, icon || '', position);
    return this.findById(id);
  },

  findById(id) {
    return getDb().prepare('SELECT * FROM links WHERE id = ?').get(id);
  },

  findByPage(pageId) {
    return getDb().prepare('SELECT * FROM links WHERE page_id = ? ORDER BY position ASC').all(pageId);
  },

  countByPage(pageId) {
    return getDb().prepare('SELECT COUNT(*) as count FROM links WHERE page_id = ?').get(pageId).count;
  },

  update(linkId, data) {
    const fields = [];
    const values = [];
    for (const [key, value] of Object.entries(data)) {
      if (['title', 'url', 'icon', 'position', 'is_active'].includes(key)) {
        fields.push(`${key} = ?`);
        values.push(value);
      }
    }
    if (fields.length === 0) return;
    values.push(linkId);
    getDb().prepare(`UPDATE links SET ${fields.join(', ')} WHERE id = ?`).run(...values);
  },

  delete(linkId) {
    getDb().prepare('DELETE FROM links WHERE id = ?').run(linkId);
  },

  reorder(pageId, linkIds) {
    const db = getDb();
    const stmt = db.prepare('UPDATE links SET position = ? WHERE id = ? AND page_id = ?');
    const transaction = db.transaction((ids) => {
      ids.forEach((id, index) => {
        stmt.run(index, id, pageId);
      });
    });
    transaction(linkIds);
  }
};

// Analytics operations
const analytics = {
  recordPageView(pageId, referrer, userAgent, ipHash) {
    getDb().prepare(`
      INSERT INTO page_views (page_id, referrer, user_agent, ip_hash) VALUES (?, ?, ?, ?)
    `).run(pageId, referrer || '', userAgent || '', ipHash || '');
  },

  recordClick(linkId, pageId, referrer, userAgent, ipHash) {
    getDb().prepare(`
      INSERT INTO clicks (link_id, page_id, referrer, user_agent, ip_hash) VALUES (?, ?, ?, ?, ?)
    `).run(linkId, pageId, referrer || '', userAgent || '', ipHash || '');
  },

  getPageStats(pageId, days = 30) {
    const db = getDb();
    const views = db.prepare(`
      SELECT COUNT(*) as count FROM page_views
      WHERE page_id = ? AND viewed_at >= datetime('now', ?)
    `).get(pageId, `-${days} days`).count;

    const clicks = db.prepare(`
      SELECT COUNT(*) as count FROM clicks
      WHERE page_id = ? AND clicked_at >= datetime('now', ?)
    `).get(pageId, `-${days} days`).count;

    const linkClicks = db.prepare(`
      SELECT l.title, l.url, COUNT(c.id) as clicks
      FROM links l
      LEFT JOIN clicks c ON c.link_id = l.id AND c.clicked_at >= datetime('now', ?)
      WHERE l.page_id = ?
      GROUP BY l.id
      ORDER BY clicks DESC
    `).all(`-${days} days`, pageId);

    const viewsByDay = db.prepare(`
      SELECT date(viewed_at) as day, COUNT(*) as count
      FROM page_views
      WHERE page_id = ? AND viewed_at >= datetime('now', ?)
      GROUP BY date(viewed_at)
      ORDER BY day ASC
    `).all(pageId, `-${days} days`);

    const clicksByDay = db.prepare(`
      SELECT date(clicked_at) as day, COUNT(*) as count
      FROM clicks
      WHERE page_id = ? AND clicked_at >= datetime('now', ?)
      GROUP BY date(clicked_at)
      ORDER BY day ASC
    `).all(pageId, `-${days} days`);

    const topReferrers = db.prepare(`
      SELECT referrer, COUNT(*) as count
      FROM page_views
      WHERE page_id = ? AND referrer != '' AND viewed_at >= datetime('now', ?)
      GROUP BY referrer
      ORDER BY count DESC
      LIMIT 10
    `).all(pageId, `-${days} days`);

    return { views, clicks, linkClicks, viewsByDay, clicksByDay, topReferrers };
  },

  getGlobalStats(days = 30) {
    const db = getDb();
    const views = db.prepare(`
      SELECT COUNT(*) as count FROM page_views WHERE viewed_at >= datetime('now', ?)
    `).get(`-${days} days`).count;
    const clicks = db.prepare(`
      SELECT COUNT(*) as count FROM clicks WHERE clicked_at >= datetime('now', ?)
    `).get(`-${days} days`).count;
    return { views, clicks };
  }
};

module.exports = { initialize, getDb, users, pages, links, analytics };
