import { Router } from 'express';

import * as settingsController from '../controllers/settings.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

router.get('/public', settingsController.getPublic);
router.get('/', authenticate, authorize('admin'), settingsController.list);
router.patch('/', authenticate, authorize('admin'), settingsController.update);

export default router;
