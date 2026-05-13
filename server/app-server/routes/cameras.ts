import { Router } from 'express';

import * as camerasController from '../controllers/cameras.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();

router.use(authenticate);

router.get('/', camerasController.list);
router.get('/status', camerasController.status);
router.get('/:id', camerasController.getOne);
router.post('/', authorize('admin'), camerasController.create);
router.put('/:id', authorize('admin'), camerasController.update);
router.delete('/:id', authorize('admin'), camerasController.remove);
router.post('/:id/start', authorize('admin', 'manager'), camerasController.start);
router.post('/:id/stop', authorize('admin', 'manager'), camerasController.stop);

export default router;
