import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import swaggerJsdoc from 'swagger-jsdoc';
import swaggerUi from 'swagger-ui-express';

import { errorHandler } from './middlewares/error-handler.js';

// Routes
import authRoutes from './routes/auth.js';
import employeesRoutes from './routes/employees.js';
import camerasRoutes from './routes/cameras.js';
import attendanceRoutes from './routes/attendance.js';
import traceRoutes from './routes/trace.js';
import reportsRoutes from './routes/reports.js';
import settingsRoutes from './routes/settings.js';

import { env } from './config/env.js';
import { getSettingsSnapshot } from './services/settings-cache.js';

const swaggerSpec = swaggerJsdoc({
  definition: {
    openapi: '3.0.0',
    info: { title: 'BHXH Camera App Server API', version: '1.0.0' },
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./routes/*.ts'],
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  // Some dev tools send X-Forwarded-For without a real proxy; we key rate-limit on
  // the TCP peer unless TRUST_PROXY is set — do not throw ERR_ERL_UNEXPECTED_X_FORWARDED_FOR.
  validate: { xForwardedForHeader: false },
});

export function createApp() {
  const app = express();
  if (env.trustProxy !== false) {
    app.set('trust proxy', env.trustProxy);
  }

  app.use(
    helmet({
      // Default `same-origin` blocks SPA on another port (e.g. Vite :5173) from reading JSON responses.
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(
    cors({
      origin: (requestOrigin, callback) => {
        if (!requestOrigin) {
          callback(null, true);
          return;
        }
        if (getSettingsSnapshot().corsOrigins.includes(requestOrigin)) {
          callback(null, true);
          return;
        }
        callback(new Error('Not allowed by CORS'));
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '10mb' }));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  // Routes
  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/employees', employeesRoutes);
  app.use('/api/cameras', camerasRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/trace', traceRoutes);
  app.use('/api/reports', reportsRoutes);
  app.use('/api/settings', settingsRoutes);

  // 404
  app.use((_req, res) => {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });

  // Error handler (must be last, 4-arg signature)
  app.use(errorHandler);

  return app;
}
