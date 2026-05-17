import { Router } from 'express';

import * as settingsController from '../controllers/settings.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

/**
 * @openapi
 * /settings/public:
 *   get:
 *     tags: [Settings]
 *     summary: Public settings (no auth)
 *     security: []
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/public', settingsController.getPublic);

router.get('/', authenticate, authorize('admin'), settingsController.list);

/**
 * @openapi
 * /settings:
 *   get:
 *     tags: [Settings]
 *     summary: List all settings (admin)
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 *   patch:
 *     tags: [Settings]
 *     summary: Update settings (admin)
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.patch('/', authenticate, authorize('admin'), settingsController.update);

export default router;
