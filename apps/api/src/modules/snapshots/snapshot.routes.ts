import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { requireWorkspaceRole } from '../../middleware/authorize.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { snapshotCreateRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { createSnapshotController } from './snapshot.controller.js';
import type { SnapshotService } from './snapshot.service.js';
import {
  createSnapshotSchema,
  listSnapshotsQuerySchema,
  restoreSnapshotSchema,
} from './snapshot.validation.js';

export function createSnapshotRouter(snapshotService: SnapshotService): Router {
  const router = Router();
  const controller = createSnapshotController(snapshotService);

  router.use(authenticate);

  router.post(
    '/:id/snapshots',
    csrfProtection,
    requireWorkspaceRole(['owner', 'editor']),
    snapshotCreateRateLimiter,
    validate(createSnapshotSchema),
    controller.create
  );

  router.get(
    '/:id/snapshots',
    requireWorkspaceRole(['owner', 'editor']),
    validate(listSnapshotsQuerySchema, 'query'),
    controller.list
  );

  router.get(
    '/:id/snapshots/:snapshotId',
    requireWorkspaceRole(['owner', 'editor']),
    controller.getById
  );

  router.post(
    '/:id/snapshots/:snapshotId/restore',
    csrfProtection,
    requireWorkspaceRole(['owner']),
    validate(restoreSnapshotSchema),
    controller.restore
  );

  return router;
}
