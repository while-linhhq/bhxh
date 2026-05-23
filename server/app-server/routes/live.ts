import { Router } from 'express';

import * as traceController from '../controllers/trace.controller.js';
import { authenticate } from '../middlewares/auth.js';

/** Live presence — tách khỏi /api/trace (tra cứu hành trình lịch sử). */
const router = Router();

router.use(authenticate);

router.get('/presence', traceController.liveView);

export default router;
