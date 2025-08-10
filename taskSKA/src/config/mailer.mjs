import nodemailer from 'nodemailer';
import { env } from './env.mjs';

export async function buildTransport() {
  if (env.SMTP.HOST) {
    return nodemailer.createTransport({
      host: env.SMTP.HOST,
      port: env.SMTP.PORT,
      secure: env.SMTP.SECURE,
      auth: (env.SMTP.USER && env.SMTP.PASS) ? { user: env.SMTP.USER, pass: env.SMTP.PASS } : undefined
    });
  }
  // Dev: print emails to console
  return nodemailer.createTransport({ jsonTransport: true });
}
