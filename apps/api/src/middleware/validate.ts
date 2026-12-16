import type { NextFunction, Request, Response } from 'express';
import type { AnyZodObject, ZodEffects } from 'zod';
import { BadRequestError } from '../utils/errors.js';

type ValidationTarget = 'body' | 'params' | 'query';
type Schema = AnyZodObject | ZodEffects<AnyZodObject>;

export function validate(schema: Schema, target: ValidationTarget = 'body') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req[target]);
    if (!result.success) {
      const fieldErrors: Record<string, string[]> = {};
      for (const issue of result.error.issues) {
        const key = issue.path.length > 0 ? issue.path.join('.') : 'root';
        if (!fieldErrors[key]) {
          fieldErrors[key] = [];
        }
        fieldErrors[key].push(issue.message);
      }
      next(new BadRequestError('Validation failed', fieldErrors));
      return;
    }

    req[target] = result.data;
    next();
  };
}
