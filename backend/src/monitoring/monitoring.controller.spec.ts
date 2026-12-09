import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { MetricsService } from './metrics.service.js';
import {
  isLoopbackAddress,
  MonitoringController,
} from './monitoring.controller.js';

const METRICS_TOKEN = 'shopflow-test-token-abcdefghijklmnopqrstuvwxyz';

const asResponse = (mock: object) => mock as unknown as Response;

async function withMetricsToken<T>(
  token: string | undefined,
  run: () => Promise<T>,
): Promise<T> {
  const previousToken = process.env.SHOPFLOW_METRICS_TOKEN;
  if (token === undefined) {
    delete process.env.SHOPFLOW_METRICS_TOKEN;
  } else {
    process.env.SHOPFLOW_METRICS_TOKEN = token;
  }

  try {
    return await run();
  } finally {
    if (previousToken === undefined) {
      delete process.env.SHOPFLOW_METRICS_TOKEN;
    } else {
      process.env.SHOPFLOW_METRICS_TOKEN = previousToken;
    }
  }
}

function makeRequest(remoteAddress: string, authorization?: string): Request {
  return {
    socket: { remoteAddress },
    headers: authorization ? { authorization } : {},
  } as unknown as Request;
}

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
    };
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

    await controller.health(request, asResponse(response));

    expect(queryRaw).toHaveBeenCalledOnce();
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'ok', checks: { database: 'ok' } }),
    );
  });

  it('returns degraded when the database query fails', async () => {
    const queryRaw = vi
      .fn()
      .mockRejectedValue(new Error('database unavailable'));
    const controller = makeController(queryRaw);
    const response = makeResponse();
    const request = {
      socket: { remoteAddress: '::1' },
    } as unknown as Request;

    await controller.health(request, asResponse(response));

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

    await controller.health(request, asResponse(response));

    expect(queryRaw).not.toHaveBeenCalled();
    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.json).toHaveBeenCalledWith({ status: 'not_found' });
  });
});

describe('MonitoringController.metricsEndpoint', () => {
  function makeController() {
    const getMetricsText = vi.fn().mockResolvedValue('shopflow_up 1\n');
    const metrics = {
      contentType: 'text/plain; version=0.0.4; charset=utf-8',
      getMetricsText,
    } as unknown as MetricsService;
    const prisma = {} as PrismaService;
    return {
      controller: new MonitoringController(prisma, metrics),
      getMetricsText,
    };
  }

  function makeResponse() {
    return {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      setHeader: vi.fn(),
      end: vi.fn(),
    };
  }

  it('serves metrics to loopback without a token', async () => {
    await withMetricsToken(undefined, async () => {
      const { controller, getMetricsText } = makeController();
      const response = makeResponse();

      await controller.metricsEndpoint(makeRequest('127.0.0.1'), asResponse(response));

      expect(getMetricsText).toHaveBeenCalledOnce();
      expect(response.setHeader).toHaveBeenCalledWith(
        'Content-Type',
        'text/plain; version=0.0.4; charset=utf-8',
      );
      expect(response.end).toHaveBeenCalledWith('shopflow_up 1\n');
    });
  });

  it('allows a remote scrape with the configured bearer token', async () => {
    await withMetricsToken(METRICS_TOKEN, async () => {
      const { controller, getMetricsText } = makeController();
      const response = makeResponse();

      await controller.metricsEndpoint(
        makeRequest('172.20.0.3', `Bearer ${METRICS_TOKEN}`),
        asResponse(response),
      );

      expect(getMetricsText).toHaveBeenCalledOnce();
      expect(response.end).toHaveBeenCalledWith('shopflow_up 1\n');
    });
  });

  it('rejects a remote scrape when no token is configured', async () => {
    await withMetricsToken(undefined, async () => {
      const { controller, getMetricsText } = makeController();
      const response = makeResponse();

      await controller.metricsEndpoint(makeRequest('172.20.0.3'), asResponse(response));

      expect(getMetricsText).not.toHaveBeenCalled();
      expect(response.status).toHaveBeenCalledWith(404);
      expect(response.json).toHaveBeenCalledWith({ status: 'not_found' });
    });
  });

  it('rejects a remote scrape with an incorrect bearer token', async () => {
    await withMetricsToken(METRICS_TOKEN, async () => {
      const { controller, getMetricsText } = makeController();
      const response = makeResponse();

      await controller.metricsEndpoint(
        makeRequest(
          '172.20.0.3',
          `Bearer ${METRICS_TOKEN.replace('shopflow', 'wrongflo')}`,
        ),
        asResponse(response),
      );

      expect(getMetricsText).not.toHaveBeenCalled();
      expect(response.status).toHaveBeenCalledWith(404);
    });
  });
});
