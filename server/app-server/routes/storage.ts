import { Router } from 'express';

import * as storageController from '../controllers/storage.controller.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);
router.get('/:bucket/*path', storageController.getObject);

export default router;
