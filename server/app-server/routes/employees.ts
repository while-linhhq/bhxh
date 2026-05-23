import { Router } from 'express';
import multer from 'multer';

import * as employeesController from '../controllers/employees.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.use(authenticate);

/**
 * @openapi
 * /employees:
 *   get:
 *     tags: [Employees]
 *     summary: List employees
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: limit
 *         schema: { type: integer }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 *   post:
 *     tags: [Employees]
 *     summary: Create employee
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
router.get('/', employeesController.list);
router.post('/', authorize('admin', 'manager'), employeesController.create);

/**
 * @openapi
 * /employees/{id}:
 *   get:
 *     tags: [Employees]
 *     summary: Get employee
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
 *     tags: [Employees]
 *     summary: Update employee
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
 *     tags: [Employees]
 *     summary: Delete employee
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       204: { description: Deleted }
 */
router.get('/:id/enrollment-photo', employeesController.enrollmentPhoto);
router.get('/:id', employeesController.getOne);
router.put('/:id', authorize('admin', 'manager'), employeesController.update);
router.delete('/:id', authorize('admin'), employeesController.remove);

/**
 * @openapi
 * /employees/{id}/enroll:
 *   post:
 *     tags: [Employees]
 *     summary: Enroll face images
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               files:
 *                 type: array
 *                 items: { type: string, format: binary }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.post('/:id/enroll', authorize('admin', 'manager'), upload.array('files', 20), employeesController.enroll);

/**
 * @openapi
 * /employees/{id}/verify-enrollment:
 *   post:
 *     tags: [Employees]
 *     summary: Verify enrollment with probe images
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               files:
 *                 type: array
 *                 items: { type: string, format: binary }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
router.post(
  '/:id/verify-enrollment',
  authorize('admin', 'manager'),
  upload.array('files', 20),
  employeesController.verifyEnrollment,
);

/**
 * @openapi
 * /employees/{id}/enrollment:
 *   delete:
 *     tags: [Employees]
 *     summary: Remove face enrollment
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       204: { description: Removed }
 */
router.delete('/:id/enrollment', authorize('admin'), employeesController.removeEnrollment);

export default router;
