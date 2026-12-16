import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { csrfProtection } from '../../middleware/csrf.js';
import { authRateLimiter } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import * as authController from './auth.controller.js';
import { loginSchema, registerSchema } from './auth.validation.js';

export const authRouter = Router();

authRouter.get('/csrf', authController.getCsrfToken);
authRouter.post('/register', authRateLimiter, csrfProtection, validate(registerSchema), authController.register);
authRouter.post('/login', authRateLimiter, csrfProtection, validate(loginSchema), authController.login);
authRouter.post('/logout', csrfProtection, authenticate, authController.logout);
authRouter.get('/me', authenticate, authController.me);
