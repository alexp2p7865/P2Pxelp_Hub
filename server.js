import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import Database from 'better-sqlite3';
import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const BOT_TOKEN = process.env.BOT_TOKEN || '';
const CHANNEL_ID = process.env.CHANNEL_ID || '';
const CHANNEL_URL = process.env.CHANNEL_URL || 'https://t.me/P2PXelphub';
const ADMIN_IDS = new Set((process.env.ADMIN_IDS || '').split(',').map(x => x.trim()).filter(Boolean));

const dataDir = path.resolve('data');
const uploadDir = path.resolve('uploads');
fs.mkdirSync(dataDir, { recursive: true });
fs.mkdirSync(uploadDir, { recursive: true });
const db = new Database(path.join(dataDir, 'hub.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT DEFAULT '',
  body TEXT DEFAULT '',
  media TEXT DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
)`);

app.use(express.json({ limit: '1mb' }));
app.use('/uploads', express.static(uploadDir));
app.use(express.static('public'));

function verifyInitData(initData) {
  if (!BOT_TOKEN || !initData) return null;
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');
  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${k}=${v}`).join('\n');
  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
  const calculated = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');
  if (!crypto.timingSafeEqual(Buffer.from(calculated, 'hex'), Buffer.from(hash, 'hex'))) return null;
  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || Math.floor(Date.now() / 1000) - authDate > 86400) return null;
  try { return JSON.parse(params.get('user') || 'null'); } catch { return null; }
}

async function getIdentity(req) {
  const user = verifyInitData(req.body?.initData || req.headers['x-telegram-init-data']);
  if (!user?.id) return { error: 'Откройте приложение через Telegram.' };
  if (!BOT_TOKEN || !CHANNEL_ID) return { error: 'Сервер ещё не настроен: добавьте BOT_TOKEN и CHANNEL_ID в .env.' };
  let member;
  try {
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getChatMember`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ chat_id: CHANNEL_ID, user_id: user.id })
    });
    const result = await response.json();
    if (!result.ok) throw new Error(result.description || 'Telegram API error');
    member = result.result;
  } catch (e) {
    return { error: `Не удалось проверить подписку: ${e.message}` };
  }
  const isMember = ['creator', 'administrator', 'member'].includes(member.status) ||
    (member.status === 'restricted' && member.is_member === true);
  return { user, isMember, isAdmin: ADMIN_IDS.has(String(user.id)) };
}

app.post('/api/access', async (req, res) => {
 console.log(‘ACCESS ROUTE CALLED’);
  const identity = await getIdentity(req);
  if (identity.error) return res.status(401).json({ ok: false, error: identity.error, channelUrl: CHANNEL_URL });
  res.json({ ok: true, isMember: identity.isMember, isAdmin: identity.isAdmin, channelUrl: CHANNEL_URL,
    user: { id: identity.user.id, first_name: identity.user.first_name || '' } });
});

app.get('/api/posts', (_req, res) => {
  const rows = db.prepare('SELECT * FROM posts ORDER BY id DESC').all().map(row => ({ ...row, media: JSON.parse(row.media || '[]') }));
  res.json(rows);
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(5).toString('hex')}${path.extname(file.originalname).toLowerCase()}`)
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, cb) => {
    const allowed = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|quicktime|webm))$/;
    cb(null, allowed.test(file.mimetype));
  }
});

app.post('/api/posts', upload.array('media', 10), async (req, res) => {
  const identity = await getIdentity(req);
  if (identity.error) return res.status(401).json({ error: identity.error });
  if (!identity.isMember) return res.status(403).json({ error: 'Сначала подпишитесь на канал.' });
  if (!identity.isAdmin) return res.status(403).json({ error: 'Недостаточно прав администратора.' });
  const { title, category, description = '', body = '' } = req.body;
  if (!title?.trim() || !category?.trim()) return res.status(400).json({ error: 'Укажите название и раздел.' });
  const media = (req.files || []).map(f => `/uploads/${f.filename}`);
  const result = db.prepare('INSERT INTO posts (title, category, description, body, media) VALUES (?, ?, ?, ?, ?)')
    .run(title.trim(), category.trim(), description, body, JSON.stringify(media));
  res.json({ ok: true, id: result.lastInsertRowid });
});

app.put('/api/posts/:id', async (req, res) => {
  const identity = await getIdentity(req);
  if (identity.error) return res.status(401).json({ error: identity.error });
  if (!identity.isAdmin) return res.status(403).json({ error: 'Недостаточно прав администратора.' });
  const { title, category, description = '', body = '' } = req.body;
  db.prepare('UPDATE posts SET title=?, category=?, description=?, body=? WHERE id=?')
    .run(title, category, description, body, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/posts/:id', async (req, res) => {
  const identity = await getIdentity(req);
  if (identity.error) return res.status(401).json({ error: identity.error });
  if (!identity.isAdmin) return res.status(403).json({ error: 'Недостаточно прав администратора.' });
  db.prepare('DELETE FROM posts WHERE id=?').run(req.params.id);
  res.json({ ok: true });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.listen(PORT, () => console.log(`P2Pxelp Hub is running at http://localhost:${PORT}`));
