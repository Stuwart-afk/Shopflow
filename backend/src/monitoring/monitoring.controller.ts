import { Controller, Get, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { MetricsService } from './metrics.service.js';

export function isLoopbackAddress(address: string | undefined): boolean {
  if (!address) {
    return false;
  }

  const normalizedAddress = address.toLowerCase().replace(/^::ffff:/, '');
  return (
    normalizedAddress === '::1' ||
    normalizedAddress === '127.0.0.1' ||
    normalizedAddress.startsWith('127.')
  );
}

function isLocalRequest(request: Request): boolean {
  // Deliberately use the socket peer address, not a client-controlled forwarded header.
  return isLoopbackAddress(request.socket.remoteAddress);
}

@Controller()
export class MonitoringController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {}

  @Get('health')
  async health(@Req() request: Request, @Res() response: Response): Promise<void> {
    if (!isLocalRequest(request)) {
      response.status(404).json({ status: 'not_found' });
      return;
    }

    try {
      await this.prisma.$queryRaw`SELECT 1`;
      response.status(200).json({
        status: 'ok',
        checks: { database: 'ok' },
        uptime_seconds: Math.floor(process.uptime()),
      });
    } catch {
      response.status(503).json({
        status: 'degraded',
        checks: { database: 'error' },
        uptime_seconds: Math.floor(process.uptime()),
      });
    }
  }

  @Get('metrics')
  async metricsEndpoint(
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    if (!isLocalRequest(request)) {
      response.status(404).json({ status: 'not_found' });
      return;
    }

    response.setHeader('Content-Type', this.metrics.contentType);
    response.end(await this.metrics.getMetricsText());
  }
}
