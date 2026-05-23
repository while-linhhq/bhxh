import { Router } from 'express';

import * as strangersController from '../controllers/strangers.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', strangersController.list);
router.delete('/:id', authorize('admin', 'manager'), strangersController.remove);
router.post('/:id/confirm', authorize('admin', 'manager'), strangersController.confirm);
router.get('/:id/references', strangersController.listReferences);
router.delete('/:id/references/:refId', strangersController.deleteReference);
router.patch('/:id/resolve', strangersController.resolve);

export default router;
