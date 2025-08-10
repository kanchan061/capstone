import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { env } from './config/env.mjs';
import { securityMiddleware } from './middlewares/security.mjs';
import { errorHandler } from './middlewares/errorHandler.mjs';
import authRoutes from './features/auth/auth.routes.mjs';
import { db } from './db/sqlite.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Core middleware
app.use(securityMiddleware());
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true }));

// Static
app.use(express.static(path.join(__dirname, '..', 'public')));

// Health
app.get('/healthz', (_req, res) => res.json({ ok: true }));

// Features
app.use(authRoutes);

// Errors
app.use(errorHandler);

export default app;
