import dotenv from 'dotenv';
dotenv.config();

export const env = {
  PORT: process.env.PORT || 3000,
  BASE_URL: process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`,
  EMAIL_LINK_TTL_HOURS: Number(process.env.EMAIL_LINK_TTL_HOURS || 24),
  SMTP: {
    HOST: process.env.SMTP_HOST || '',
    PORT: Number(process.env.SMTP_PORT || 587),
    SECURE: String(process.env.SMTP_SECURE || 'false') === 'true',
    USER: process.env.SMTP_USER || '',
    PASS: process.env.SMTP_PASS || '',
    FROM: process.env.SMTP_FROM || 'taskSKA <no-reply@taskska.local>'
  }
};
