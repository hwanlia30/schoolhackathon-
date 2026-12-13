import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { fileURLToPath } from 'node:url';
import { chatSchema } from './validation.js';
import { AppError, publicError } from './errors.js';

const frontend = fileURLToPath(new URL('../frontend/', import.meta.url));

export function createApp({ coach, rateLimitMax = 30, trustProxyHops = 0 }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxyHops);
  app.use(helmet({
    contentSecurityPolicy: { directives: {
      defaultSrc: ["'self'"], scriptSrc: ["'self'"],
      styleSrc: ["'self'"], connectSrc: ["'self'"],
      // Do not upgrade localhost HTTP to HTTPS during local development.
      upgradeInsecureRequests: null,
    } },
  }));
  app.use('/api', (_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  app.get('/api/health', (_req, res) => res.json({ status: 'ok', demo: coach.demo, provider: coach.demo ? 'demo' : 'openai' }));

  const limiter = rateLimit({
    windowMs: 60_000, limit: rateLimitMax, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many messages. Wait a minute, then try again.', code: 'RATE_LIMIT' },
  });
  app.use(['/api/chat', '/api/starters'], limiter, (req, _res, next) => {
    if (req.method === 'POST' && !req.is('application/json')) {
      return next(new AppError(415, 'CONTENT_TYPE', 'Send the request as application/json.'));
    }
    next();
  }, express.json({ limit: '96kb', strict: true }));

  const handleChat = async (req, res, next) => {
    try {
      const body = req.path === '/api/starters' && req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? { ...req.body, mode: 'starters' } : req.body;
      const parsed = chatSchema.safeParse(body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please check your message and context fields.', code: 'VALIDATION',
          details: parsed.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })) });
      }
      const controller = new AbortController();
      const cancel = () => { if (!res.writableEnded) controller.abort(); };
      res.on('close', cancel);
      try {
        const result = await coach.respond(parsed.data, controller.signal);
        if (!res.destroyed) res.json(result);
      } finally { res.off('close', cancel); }
    } catch (error) { next(error); }
  };
  app.post('/api/chat', handleChat);
  app.post('/api/starters', handleChat);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'That API endpoint does not exist.', code: 'NOT_FOUND' }));

  // Only publish these three frontend files, never repository or backend files.
  app.get(['/', '/index.html'], (_req, res) => res.sendFile('index.html', { root: frontend }));
  app.get('/style.css', (_req, res) => res.sendFile('style.css', { root: frontend }));
  app.get('/script.js', (_req, res) => res.sendFile('script.js', { root: frontend }));
  app.use((_req, res) => res.status(404).send('Page not found.'));
  app.use((error, _req, res, _next) => {
    if (res.headersSent || res.destroyed) return;
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'This message is too large. Please shorten it.', code: 'TOO_LARGE' });
    if (error.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request contains invalid JSON.', code: 'INVALID_JSON' });
    const safe = publicError(error);
    // Do not log request bodies, conversations, credentials, or raw provider errors.
    res.status(safe.status).json({ error: safe.message, code: safe.code });
  });
  return app;
}
