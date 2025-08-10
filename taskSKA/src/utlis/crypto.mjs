import crypto from 'crypto';

export const sha256hex = (v) => crypto.createHash('sha256').update(v).digest('hex');

export function randomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}
