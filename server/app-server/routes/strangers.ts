import { Router } from 'express';

import * as strangersController from '../controllers/strangers.controller.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', strangersController.list);
router.get('/:id/references', strangersController.listReferences);
router.delete('/:id/references/:refId', strangersController.deleteReference);
router.patch('/:id/resolve', strangersController.resolve);

export default router;
