'use strict';
// Base de dados SQLite (node:sqlite, sem dependências): sites, utilizador, sessões e verificações de disponibilidade.
// As estatísticas do Google Analytics não são guardadas aqui: ficam em cache na memória (src/metrics.js).
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const BASE_DIR = path.join(__dirname, '..');
const DATA_DIR = process.env.DASH_DATA_DIR || path.join(BASE_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'dashboard.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS sites (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    domain TEXT NOT NULL UNIQUE,
    client TEXT DEFAULT '',
    ga4_property_id TEXT DEFAULT '',
    measurement_id TEXT DEFAULT '',
    share_token TEXT UNIQUE,
    position INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    notes TEXT DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS uptime (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    checked_at TEXT NOT NULL,
    ok INTEGER NOT NULL,
    status INTEGER,
    ms INTEGER,
    error TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS uptime_site_time ON uptime(site_id, checked_at);
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);
`;

// Sites geridos pela Omni Digital no primeiro arranque (propriedades GA4 lidas no Site Kit de cada WordPress).
// Os que só têm um ID de medição (G-…) precisam do ID da propriedade, a preencher em «Sites».
const DEFAULT_SITES = [
  ['Omni Digital', 'omnidigital.fr', 'Omni Digital', '506482162', 'G-06Y5WNST5T'],
  ['Les Bras Cassés', 'lesbrascasses.fr', '', '506430888', 'G-4M5PW0ZW0B'],
  ['Pratik Informatique', 'pratik-informatique.fr', '', '510610998', 'G-2Q4Q5CDWN9'],
  ['SBE Boutique', 'sbe-boutique.com', '', '499600033', 'G-7JCSB6QVNT'],
  ['Broken Arms', 'brokenarms.fr', '', '', 'G-W3J8Z8NB0M'],
  ['Digital Réseau', 'digitalreseau.fr', '', '', ''],
];

let conn = null;
const clean = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
const plain = (row) => (row ? { ...row } : row);
const api = {
  run: (sql, ...p) => conn.prepare(sql).run(...p.map(clean)),
  get: (sql, ...p) => plain(conn.prepare(sql).get(...p.map(clean))),
  all: (sql, ...p) => conn.prepare(sql).all(...p.map(clean)).map(plain),
  val: (sql, ...p) => { const r = conn.prepare(sql).get(...p.map(clean)); return r ? Object.values(r)[0] : undefined; },
};

const pad = (n) => String(n).padStart(2, '0');
function ts(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// Alterações pontuais aos dados, aplicadas uma única vez (versão guardada em PRAGMA user_version).
const MIGRATIONS = [
  // 1: parfolys.fr deixou de ser gerido pela Omni Digital
  () => api.run("DELETE FROM sites WHERE domain = 'parfolys.fr'"),
];
function migrate() {
  const v = api.val('PRAGMA user_version') || 0;
  for (let i = v; i < MIGRATIONS.length; i++) {
    MIGRATIONS[i]();
    conn.exec(`PRAGMA user_version = ${i + 1}`);
    console.log(`[db] migração ${i + 1} aplicada`);
  }
}

function init() {
  if (conn) return conn;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  conn = new DatabaseSync(DB_PATH);
  conn.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 10000; PRAGMA foreign_keys = ON;');
  conn.exec(SCHEMA);
  if (!api.val('SELECT COUNT(*) FROM sites')) {
    DEFAULT_SITES.forEach(([name, domain, client, prop, mid], i) => api.run(
      'INSERT INTO sites(name, domain, client, ga4_property_id, measurement_id, position, created_at) VALUES(?,?,?,?,?,?,?)',
      name, domain, client, prop, mid, i, ts()));
  }
  migrate();
  return conn;
}

module.exports = { ...api, init, ts, DATA_DIR, DB_PATH };
