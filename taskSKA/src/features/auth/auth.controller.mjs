import * as svc from './auth.service.mjs';
import { ok, fail } from '../../utils/respond.mjs';
import { validateEmail, validateName, validatePassword } from './auth.validators.mjs';

export async function register(req, res) {
  try {
    const { fullName, email, password } = req.body || {};
    const name = (fullName || '').trim();
    const mail = (email || '').trim().toLowerCase();

    if (!validateName(name)) return fail(res, 400, 'Full name must contain only letters and be less than 150 characters.');
    if (!validateEmail(mail)) return fail(res, 400, 'Invalid email format.');
    if (!validatePassword(password)) return fail(res, 400, 'Password must be 8–150 characters.');

    const message = await svc.registerAndSendVerification({ name, email: mail, password });
    return ok(res, { message });
  } catch (e) {
    console.error(e);
    return fail(res, 500, 'Internal server error');
  }
}

export function verify(req, res) {
  const { token = '', email = '' } = req.query;
  svc.verifyEmail({ token: String(token), email: String(email).toLowerCase().trim() })
    .then(msg => res.send(`<h2>${msg}</h2>`))
    .catch(err => res.status(400).send(`<h2>${err.message}</h2>`));
}
