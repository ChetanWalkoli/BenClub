import bcrypt from 'bcryptjs';
import { User, toSafeUser, type SafeUser } from '../../models/user.model.js';
import { ConflictError, UnauthorizedError } from '../../utils/errors.js';
import type { LoginInput, RegisterInput } from './auth.validation.js';

const BCRYPT_ROUNDS = 12;
// Dummy bcrypt hash used to keep response timing consistent when an account does not exist
const DUMMY_PASSWORD_HASH = '$2a$12$C6UzMDM.H6dfI/f/IKcEeO7e9J8lN7i1k8M2pZ1hB1uE4xG8rP7K.';

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function registerUser(input: RegisterInput): Promise<SafeUser> {
  const email = normalizeEmail(input.email);
  const name = input.name.trim();

  const existing = await User.exists({ email });
  if (existing) {
    throw new ConflictError('An account with this email already exists', {
      email: ['An account with this email already exists'],
    });
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  try {
    const user = await User.create({
      name,
      email,
      passwordHash,
    });
    return toSafeUser(user);
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err && (err as { code?: number }).code === 11000) {
      throw new ConflictError('An account with this email already exists', {
        email: ['An account with this email already exists'],
      });
    }
    throw err;
  }
}

export async function authenticateUser(input: LoginInput): Promise<SafeUser> {
  const email = normalizeEmail(input.email);
  const user = await User.findOne({ email }).select('+passwordHash');

  const hashToCompare = user?.passwordHash ?? DUMMY_PASSWORD_HASH;
  const isPasswordValid = await bcrypt.compare(input.password, hashToCompare);

  if (!user || !isPasswordValid) {
    throw new UnauthorizedError('Invalid email or password');
  }

  return toSafeUser(user);
}
