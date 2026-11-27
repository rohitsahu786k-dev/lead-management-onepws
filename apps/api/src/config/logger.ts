import pino from 'pino';
import { env } from '../config/env.js';

export const logger = pino({
  level: env.logLevel,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.body.password',
      'smtpPass',
      'password',
      'passwordHash',
      'token',
      'secret',
    ],
    censor: '[REDACTED]',
  },
});
