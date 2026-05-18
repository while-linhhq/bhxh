import { Router } from 'express';

import * as camerasController from '../controllers/cameras.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

/**
 * @openapi
 * /cameras:
 *   get:
 *     tags: [Cameras]
 *     summary: List cameras
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 *   post:
 *     tags: [Cameras]
 *     summary: Create camera (admin)
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object }
 *     responses:
 *       201:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/', camerasController.list);
router.post('/', authorize('admin'), camerasController.create);

/**
 * @openapi
 * /cameras/status:
 *   get:
 *     tags: [Cameras]
 *     summary: AI pipeline status for all cameras
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.get('/status', camerasController.status);

router.get('/topology', camerasController.getTopology);
router.put('/topology', authorize('admin', 'manager'), camerasController.upsertTopology);

/**
 * @openapi
 * /cameras/stats/stream:
 *   get:
 *     tags: [Cameras]
 *     summary: SSE stream of live camera FPS stats
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         description: text/event-stream
 */
router.get('/stats/stream', camerasController.statsStream);

/**
 * @openapi
 * /cameras/{id}:
 *   get:
 *     tags: [Cameras]
 *     summary: Get camera by id
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 *   put:
 *     tags: [Cameras]
 *     summary: Update camera (admin)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 *   delete:
 *     tags: [Cameras]
 *     summary: Delete camera (admin)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       204: { description: Deleted }
 */
router.get('/:id', camerasController.getOne);
router.put('/:id', authorize('admin'), camerasController.update);
router.delete('/:id', authorize('admin'), camerasController.remove);

/**
 * @openapi
 * /cameras/{id}/start:
 *   post:
 *     tags: [Cameras]
 *     summary: Start AI stream
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.post('/:id/start', authorize('admin', 'manager'), camerasController.start);

/**
 * @openapi
 * /cameras/{id}/stop:
 *   post:
 *     tags: [Cameras]
 *     summary: Stop AI stream
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.post('/:id/stop', authorize('admin', 'manager'), camerasController.stop);

/**
 * @openapi
 * /cameras/{id}/debug-preview:
 *   post:
 *     tags: [Cameras]
 *     summary: Enable/disable debug live preview stream
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [enabled]
 *             properties:
 *               enabled: { type: boolean }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.post('/:id/debug-preview', authorize('admin', 'manager'), camerasController.setDebugPreview);

export default router;
