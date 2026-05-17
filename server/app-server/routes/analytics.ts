import { Router } from 'express';
import * as analyticsController from '../controllers/analytics.controller.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();
router.use(authenticate);

/**
 * @openapi
 * /analytics/dashboard:
 *   get:
 *     tags: [Analytics]
 *     summary: Dashboard statistics (day / month / year)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: period
 *         schema: { type: string, enum: [day, month, year] }
 *       - in: query
 *         name: date
 *         schema: { type: string, format: date }
 *         description: YYYY-MM-DD (period=day)
 *       - in: query
 *         name: month
 *         schema: { type: string }
 *         description: YYYY-MM (period=month)
 *       - in: query
 *         name: year
 *         schema: { type: integer }
 *         description: YYYY (period=year)
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/dashboard', analyticsController.dashboard);

export default router;
