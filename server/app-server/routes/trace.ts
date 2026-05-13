import { Router } from 'express';

import * as traceController from '../controllers/trace.controller.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

router.get('/subjects/:identityId/journey', traceController.journey);
router.get('/cameras/live', traceController.liveView);
router.get('/strangers', traceController.strangers);
router.get('/alerts/long-stay', traceController.longStayAlerts);

export default router;
