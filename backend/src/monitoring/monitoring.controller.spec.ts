import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { MetricsService } from './metrics.service.js';
import {
  isLoopbackAddress,
  MonitoringController,
} from './monitoring.controller.js';

describe('isLoopbackAddress', () => {
  it.each(['127.0.0.1', '127.20.30.40', '::1', '::ffff:127.0.0.1'])(
    'allows loopback address %s',
    (address) => {
      expect(isLoopbackAddress(address)).toBe(true);
    },
  );

  it.each([undefined, '', '192.168.1.20', '::ffff:192.168.1.20'])(
    'rejects non-loopback address %s',
    (address) => {
      expect(isLoopbackAddress(address)).toBe(false);
    },
  );
});

describe('MonitoringController.health', () => {
  function makeResponse() {
    return {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    } as unknown as Response;
  }

  function makeController(queryRaw: ReturnType<typeof vi.fn>) {
    const prisma = { $queryRaw: queryRaw } as unknown as PrismaService;
    const metrics = {} as MetricsService;
    return new MonitoringController(prisma, metrics);
  }

  it('returns healthy when the database query succeeds', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ result: 1 }]);
    const controller = makeController(queryRaw);
    const response = makeResponse();
    const request = {
      socket: { remoteAddress: '127.0.0.1' },
    } as unknown as Request;

    await controller.health(request, response);

    expect(queryRaw).toHaveBeenCalledOnce();
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ok', checks: { database: 'ok' } }),
    );
  });

  it('returns degraded when the database query fails', async () => {
    const queryRaw = vi.fn().mockRejectedValue(new Error('database unavailable'));
    const controller = makeController(queryRaw);
    const response = makeResponse();
    const request = {
      socket: { remoteAddress: '::1' },
    } as unknown as Request;

    await controller.health(request, response);

    expect(response.status).toHaveBeenCalledWith(503);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'degraded',
        checks: { database: 'error' },
      }),
    );
  });

  it('does not expose health details to a non-loopback client', async () => {
    const queryRaw = vi.fn();
    const controller = makeController(queryRaw);
    const response = makeResponse();
    const request = {
      socket: { remoteAddress: '192.168.1.20' },
    } as unknown as Request;

    await controller.health(request, response);

    expect(queryRaw).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith({ status: 'not_found' });
  });
});
