import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from '../../db/sqlite.mjs';
import { sha256hex, randomToken } from '../../utils/crypto.mjs';
import { env } from '../../config/env.mjs';
import { buildTransport } from '../../config/mailer.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Email templates
const tplDir = path.join(__dirname, 'email');
const tplHtml = fs.readFileSync(path.join(tplDir, 'verify.html'), 'utf-8');
const tplText = fs.readFileSync(path.join(tplDir, 'verify.txt'), 'utf-8');

function render(tpl, params) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => params[k] ?? '');
}

export async function registerAndSendVerification({ name, email, password }) {
  // check if exists
  const existing = db.prepare('SELECT id, is_verified FROM users WHERE email = ?').get(email);
  let userId;

  if (!existing) {
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = sha256hex(salt + password); // salted SHA-256 (per AC)
    const info = db.prepare(`
      INSERT INTO users (full_name, email, password_hash, salt, is_verified)
      VALUES (?, ?, ?, ?, 0)
    `).run(name, email, passwordHash, salt);
    userId = info.lastInsertRowid;
  } else {
    if (existing.is_verified) throw new Error('Email already in use.');
    userId = existing.id;
  }

  // invalidate previous tokens
  db.prepare('DELETE FROM verification_tokens WHERE user_id = ?').run(userId);

  // create new token and store its hash
  const tokenPlain = randomToken(32);
  const tokenHash = sha256hex(tokenPlain);
  const expiresAt = new Date(Date.now() + env.EMAIL_LINK_TTL_HOURS * 3600 * 1000)
    .toISOString().replace('T', ' ').slice(0, 19);

  db.prepare(`
    INSERT INTO verification_tokens (user_id, token_hash, expires_at)
    VALUES (?, ?, ?)
  `).run(userId, tokenHash, expiresAt);

  const link = `${env.BASE_URL}/verify?token=${tokenPlain}&email=${encodeURIComponent(email)}`;

  // send email
  const transporter = await buildTransport();
  const html = render(tplHtml, { name, link, hours: String(env.EMAIL_LINK_TTL_HOURS) });
  const text = render(tplText, { name, link, hours: String(env.EMAIL_LINK_TTL_HOURS) });

  const info = await transporter.sendMail({
    from: env.SMTP.FROM,
    to: email,
    subject: 'Verify your taskSKA account',
    text, html
  });

  if (transporter.options?.jsonTransport) {
    console.log('Email (dev jsonTransport):', info.message);
  }

  return existing && !existing.is_verified
    ? 'Account exists but is not verified. We re-sent a verification link to your email.'
    : 'Registration successful! Please check your email for a verification link.';
}

export async function verifyEmail({ token, email }) {
  if (!token || !email) throw new Error('Invalid verification link.');

  const user = db.prepare('SELECT id, is_verified FROM users WHERE email = ?').get(email);
  if (!user) throw new Error('Invalid verification link.');
  if (user.is_verified) return 'Your account is already verified. You can close this window and sign in.';

  const tokenHash = sha256hex(token);
  const row = db.prepare(`
    SELECT id, expires_at, used_at FROM verification_tokens
    WHERE user_id = ? AND token_hash = ?
  `).get(user.id, tokenHash);

  if (!row) throw new Error('Verification link is invalid or has been replaced.');
  if (row.used_at) throw new Error('This link has already been used.');

  if (new Date(row.expires_at + 'Z') < new Date()) {
    throw new Error('Verification link has expired. Please re-register to receive a new email.');
  }

  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET is_verified = 1 WHERE id = ?').run(user.id);
    db.prepare('UPDATE verification_tokens SET used_at = datetime("now") WHERE id = ?').run(row.id);
    db.prepare('DELETE FROM verification_tokens WHERE user_id = ? AND used_at IS NULL').run(user.id);
  });
  tx();

  return 'Email verified! You can now close this window and sign in.';
}
