import type { NextFunction, Request, Response } from 'express';
import { User, toSafeUser } from '../models/user.model.js';
import { UnauthorizedError } from '../utils/errors.js';

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = req.session?.userId;
    if (!userId) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }

    const user = await User.findById(userId);
    if (!user) {
      req.session.destroy(() => {});
      next(new UnauthorizedError('Session is no longer valid'));
      return;
    }

    req.currentUser = toSafeUser(user);
    next();
  } catch (err) {
    next(err);
  }
}
