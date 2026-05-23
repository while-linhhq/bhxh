import { Router } from 'express';

import * as traceController from '../controllers/trace.controller.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

/**
 * @openapi
 * /trace/subjects/{identityId}/journey:
 *   get:
 *     tags: [Trace]
 *     summary: Subject journey across cameras
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: identityId
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/subjects/:identityId/journey', traceController.journey);

/**
 * @openapi
 * /trace/cameras/live:
 *   get:
 *     tags: [Trace]
 *     summary: Live tracks per camera
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/cameras/live', traceController.liveView);

/**
 * @openapi
 * /trace/strangers:
 *   get:
 *     tags: [Trace]
 *     summary: List stranger + pending (unknown) visits
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: date
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: include_unknown
 *         description: If true (default), include identity_type unknown (chưa đủ vote face).
 *         schema: { type: boolean, default: true }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/strangers', traceController.strangers);

/**
 * @openapi
 * /trace/alerts/long-stay:
 *   get:
 *     tags: [Trace]
 *     summary: Long-stay alerts
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/alerts/long-stay', traceController.longStayAlerts);

router.delete('/visits/:id', traceController.deleteVisit);

export default router;
