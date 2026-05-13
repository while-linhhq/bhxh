import { Router } from 'express';

import * as attendanceController from '../controllers/attendance.controller.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', attendanceController.list);
router.get('/today', attendanceController.today);

export default router;
