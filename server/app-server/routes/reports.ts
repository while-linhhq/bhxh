import { Router } from 'express';

import * as reportsController from '../controllers/reports.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);
router.use(authorize('admin', 'manager'));

/**
 * @openapi
 * /reports/types:
 *   get:
 *     tags: [Reports]
 *     summary: List available report types
 */
router.get('/types', reportsController.listReportTypes);

/**
 * @openapi
 * /reports/export:
 *   get:
 *     tags: [Reports]
 *     summary: Export report (Excel or PDF)
 *     parameters:
 *       - in: query
 *         name: type
 *         required: true
 *         schema:
 *           type: string
 *           enum: [attendance, presence, journey, strangers, unconfirmed]
 *       - in: query
 *         name: format
 *         schema: { type: string, enum: [xlsx, pdf], default: xlsx }
 *       - in: query
 *         name: from
 *         required: true
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: to
 *         required: true
 *         schema: { type: string, format: date }
 */
router.get('/export', reportsController.exportReportHandler);

/** Legacy attendance Excel export */
router.get('/attendance', reportsController.attendanceReport);

export default router;
