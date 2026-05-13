import { Router } from 'express';

import * as reportsController from '../controllers/reports.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);
router.get('/attendance', authorize('admin', 'manager'), reportsController.attendanceReport);

export default router;
