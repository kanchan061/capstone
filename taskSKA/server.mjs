import express from 'express';
import Database from 'better-sqlite3';
import crypto from 'crypto';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import nodemailer from 'nodemailer';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;
const EMAIL_LINK_TTL_HOURS = parseInt(process.env.EMAIL_LINK_TTL_HOURS || '24', 10);

// --- Database (SQLite) ---
const db = new Database(path.join(__dirname, 'data.sqlite'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  is_verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS verification_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tokens_user ON verification_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_tokens_token_hash ON verification_tokens(token_hash);
`);

// --- Mailer ---
async function buildTransport() {
  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: String(process.env.SMTP_SECURE || 'false') === 'true',
      auth: (process.env.SMTP_USER && process.env.SMTP_PASS)
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined
    });
  }
  // Dev fallback: print emails to console as JSON (no external network)
  return nodemailer.createTransport({ jsonTransport: true });
}
const transporter = await buildTransport();
const MAIL_FROM = process.env.SMTP_FROM || 'taskSKA <no-reply@taskska.local>';

// --- Helpers ---
const sha256hex = (v) => crypto.createHash('sha256').update(v).digest('hex');
function validateName(name) { return /^[A-Za-z]{1,150}$/.test(name); } // only alpha, <150
function validateEmail(email) { return /^\S+@\S+\.\S+$/.test(email); }
function validatePassword(pw) { return typeof pw === 'string' && pw.length >= 8 && pw.length <= 150; }
function nowPlus(hours) {
  const d = new Date(Date.now() + hours * 3600 * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 19);
}

// --- Middleware ---
app.use(helmet());
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true }));

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false
});

// --- Static ---
app.use(express.static(path.join(__dirname, 'public')));

// --- Routes ---

// Health
app.get('/healthz', (_req, res) => res.json({ ok: true }));

// Register
app.post('/api/auth/register', registerLimiter, async (req, res) => {
  try {
    const { fullName, email, password } = req.body || {};
    const name = (fullName || '').trim();
    const mail = (email || '').trim().toLowerCase();

    if (!validateName(name)) return res.status(400).json({ error: 'Full name must be only letters and less than 150 characters.' });
    if (!validateEmail(mail)) return res.status(400).json({ error: 'Invalid email format.' });
    if (!validatePassword(password)) return res.status(400).json({ error: 'Password must be 8–150 characters.' });

    // Check existing
    const existing = db.prepare('SELECT id, is_verified FROM users WHERE email = ?').get(mail);
    if (existing && existing.is_verified) {
      return res.status(409).json({ error: 'Email already in use.' });
    }

    // Create or reuse user
    let userId;
    if (!existing) {
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = sha256hex(salt + password); // salted SHA-256 per AC
      const info = db.prepare(`
        INSERT INTO users (full_name, email, password_hash, salt, is_verified)
        VALUES (?, ?, ?, ?, 0)
      `).run(name, mail, passwordHash, salt);
      userId = info.lastInsertRowid;
    } else {
      userId = existing.id;
    }

    // Invalidate previous tokens
    db.prepare('DELETE FROM verification_tokens WHERE user_id = ?').run(userId);

    // Create verification token (store hash only)
    const tokenPlain = crypto.randomBytes(32).toString('hex');
    const tokenHash = sha256hex(tokenPlain);
    const expiresAt = nowPlus(EMAIL_LINK_TTL_HOURS);
    db.prepare(`
      INSERT INTO verification_tokens (user_id, token_hash, expires_at)
      VALUES (?, ?, ?)
    `).run(userId, tokenHash, expiresAt);

    const link = `${BASE_URL}/verify?token=${tokenPlain}&email=${encodeURIComponent(mail)}`;

    // Send email
    const mailOptions = {
      from: MAIL_FROM,
      to: mail,
      subject: 'Verify your taskSKA account',
      text:
`Hi ${name},

Thanks for signing up for taskSKA. Please verify your email by opening this link:

${link}

This link expires in ${EMAIL_LINK_TTL_HOURS} hours.

If you didn't request this, you can ignore this email.`,
      html:
`<p>Hi ${name},</p>
<p>Thanks for signing up for <b>taskSKA</b>. Please verify your email by clicking the button below:</p>
<p><a href="${link}" style="display:inline-block;background:#4361ee;color:#fff;padding:10px 16px;border-radius:10px;text-decoration:none">Verify email</a></p>
<p>Or paste this link into your browser:<br><a href="${link}">${link}</a></p>
<p>This link expires in ${EMAIL_LINK_TTL_HOURS} hours.</p>`
    };

    const info = await transporter.sendMail(mailOptions);
    if (transporter.options?.jsonTransport) {
      console.log('Email (dev jsonTransport):', info.message);
    }

    const message = existing && !existing.is_verified
      ? 'Account exists but is not verified. We re-sent a verification link to your email.'
      : 'Registration successful! Please check your email for a verification link.';

    return res.status(200).json({ message });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

// Verify endpoint
app.get('/verify', (req, res) => {
  const token = String(req.query.token || '');
  const email = String(req.query.email || '').toLowerCase().trim();
  if (!token || !email) return res.status(400).send('<h2>Invalid verification link.</h2>');

  const user = db.prepare('SELECT id, is_verified FROM users WHERE email = ?').get(email);
  if (!user) return res.status(400).send('<h2>Invalid verification link.</h2>');
  if (user.is_verified) return res.send('<h2>Your account is already verified. You can close this window and sign in.</h2>');

  const tokenHash = sha256hex(token);
  const row = db.prepare(`
    SELECT id, expires_at, used_at FROM verification_tokens
    WHERE user_id = ? AND token_hash = ?
  `).get(user.id, tokenHash);

  if (!row) return res.status(400).send('<h2>Verification link is invalid or has been replaced.</h2>');
  if (row.used_at) return res.status(400).send('<h2>This link has already been used.</h2>');
  if (new Date(row.expires_at + 'Z') < new Date()) {
    return res.status(400).send('<h2>Verification link has expired. Please re-register to receive a new email.</h2>');
  }

  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET is_verified = 1 WHERE id = ?').run(user.id);
    db.prepare('UPDATE verification_tokens SET used_at = datetime("now") WHERE id = ?').run(row.id);
    db.prepare('DELETE FROM verification_tokens WHERE user_id = ? AND used_at IS NULL').run(user.id);
  });
  tx();

  res.send('<h2>Email verified! You can now close this window and sign in.</h2>');
});

app.listen(PORT, () => {
  console.log(`taskSKA Sprint 1 server running at ${BASE_URL}`);
});
