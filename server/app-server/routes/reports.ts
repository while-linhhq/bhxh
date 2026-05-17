import { Router } from 'express';

import * as reportsController from '../controllers/reports.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

/**
 * @openapi
 * /reports/attendance:
 *   get:
 *     tags: [Reports]
 *     summary: Export attendance report (Excel)
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: from
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         schema: { type: string, format: date }
 *     responses:
 *       200:
 *         description: Excel file
 *         content:
 *           application/vnd.openxmlformats-officedocument.spreadsheetml.sheet:
 *             schema: { type: string, format: binary }
 */
router.get('/attendance', authorize('admin', 'manager'), reportsController.attendanceReport);

export default router;
