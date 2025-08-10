import { Router } from 'express';
import { register, verify } from './auth.controller.mjs';
import { registerLimiter } from '../../middlewares/rateLimit.mjs';

const router = Router();

router.post('/api/auth/register', registerLimiter, register);
router.get('/verify', verify);

export default router;
