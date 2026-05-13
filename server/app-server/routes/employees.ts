import { Router } from 'express';
import multer from 'multer';

import * as employeesController from '../controllers/employees.controller.js';
import { authenticate, authorize } from '../middlewares/auth.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.use(authenticate);

router.get('/', employeesController.list);
router.get('/:id', employeesController.getOne);
router.post('/', authorize('admin', 'manager'), employeesController.create);
router.put('/:id', authorize('admin', 'manager'), employeesController.update);
router.delete('/:id', authorize('admin'), employeesController.remove);
router.post('/:id/enroll', authorize('admin', 'manager'), upload.array('files', 20), employeesController.enroll);
router.post(
  '/:id/verify-enrollment',
  authorize('admin', 'manager'),
  upload.array('files', 20),
  employeesController.verifyEnrollment,
);
router.delete('/:id/enrollment', authorize('admin'), employeesController.removeEnrollment);

export default router;
