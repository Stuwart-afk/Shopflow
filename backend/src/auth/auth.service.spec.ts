import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
  });

  function makeAuthHarness(overrides: any = {}) {
    const prisma: any = {
      user: {
        findUnique: vi.fn(),
        create: vi.fn(),
        update: vi.fn(),
      },
      staffProfile:{updateMany:vi.fn()},
      passwordResetToken: {
        deleteMany: vi.fn(),
        create: vi.fn(),
        findUnique: vi.fn(),
        delete: vi.fn(),
      },
      $transaction: vi.fn(async (ops: any[]) => Promise.all(ops)),
      ...overrides.prisma,
    };
    const jwtService: any = {
      sign: vi.fn(() => 'signed-jwt-token'),
    };
    const mailService: any = overrides.mailService ?? {
      isConfigured: vi.fn(() => false),
      sendMail: vi.fn(async () => false),
    };
    return {
      service: new AuthService(prisma, jwtService, mailService),
      prisma,
      jwtService,
      mailService,
    };
  }

  it('normalizes email and creates a customer account on register', async () => {
    const { service, prisma } = makeAuthHarness();
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      name: 'Maria Santos',
      email: 'maria@example.com',
      password_hash: 'hashed',
      role: 'customer',
      is_active: true,
    });

    const result = await service.register({
      name: ' Maria Santos ',
      email: ' Maria@Example.com ',
      password: 'Password123',
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'maria@example.com' },
    });
    expect(result).not.toHaveProperty('password_hash');
    expect(result.email).toBe('maria@example.com');
  });

  it('rejects duplicate email registration', async () => {
    const { service, prisma } = makeAuthHarness();
    prisma.user.findUnique.mockResolvedValue({ id: 'existing-1' });

    await expect(
      service.register({
        name: 'Maria',
        email: 'maria@example.com',
        password: 'Password123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('blocks deactivated accounts during login', async () => {
    const { service, prisma } = makeAuthHarness();
    const password_hash = await bcrypt.hash('Password123', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Inactive User',
      email: 'inactive@example.com',
      password_hash,
      role: 'customer',
      is_active: false,
    });

    await expect(
      service.login({ email: 'inactive@example.com', password: 'Password123' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('rejects invalid passwords during login', async () => {
    const { service, prisma } = makeAuthHarness();
    const password_hash = await bcrypt.hash('CorrectPass1', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Active User',
      email: 'user@example.com',
      password_hash,
      role: 'customer',
      is_active: true,
    });

    await expect(
      service.login({ email: 'user@example.com', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('returns signed JWT for active valid user login', async () => {
    const { service, prisma, jwtService } = makeAuthHarness();
    const password_hash = await bcrypt.hash('Password123', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'Advisor One',
      email: 'advisor@example.com',
      password_hash,
      role: 'service_advisor',
      is_active: true,
    });

    const res = await service.login({
      email: 'Advisor@Example.com',
      password: 'Password123',
    });

    expect(jwtService.sign).toHaveBeenCalled();
    expect(res.access_token).toBe('signed-jwt-token');
    expect(res.user.role).toBe('service_advisor');
  });

  it('never leaks reset_token in production responses', async () => {
    process.env.NODE_ENV = 'production';
    const { service, prisma } = makeAuthHarness();
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'User',
      email: 'user@example.com',
      is_active: true,
    });

    const res = await service.requestPasswordReset({ email: 'user@example.com' });
    expect(res.reset_token).toBeUndefined();
    expect(prisma.passwordResetToken.create).toHaveBeenCalled();
  });

  it('sends reset email via MailService and omits token when SMTP is configured', async () => {
    process.env.NODE_ENV = 'development';
    const mailService = {
      isConfigured: vi.fn(() => true),
      sendMail: vi.fn(async () => true),
    };
    const { service, prisma } = makeAuthHarness({ mailService });
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      name: 'User',
      email: 'user@example.com',
      is_active: true,
    });

    const res = await service.requestPasswordReset({ email: 'user@example.com' });
    expect(mailService.sendMail).toHaveBeenCalledTimes(1);
    expect(res.reset_token).toBeUndefined();
  });

  it('rejects expired password reset tokens', async () => {
    const { service, prisma } = makeAuthHarness();
    prisma.passwordResetToken.findUnique.mockResolvedValue({
      id: 'tok-1',
      user_id: 'user-1',
      expires_at: new Date(Date.now() - 60_000),
    });

    await expect(
      service.resetPassword({ token: 'expired-token', password: 'NewPassword1' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
