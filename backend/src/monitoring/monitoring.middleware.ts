import type { NextFunction, Request, Response } from 'express';
import { MetricsService } from './metrics.service.js';

const ALLOWED_METHODS = new Set([
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
]);

function getRouteLabel(request: Request): string {
  const routePath = request.route?.path;

  if (typeof routePath === 'string') {
    return routePath || '/';
  }

  if (Array.isArray(routePath)) {
    const firstStaticRoute = routePath.find(
      (candidate): candidate is string => typeof candidate === 'string',
    );
    return firstStaticRoute ?? 'dynamic';
  }

  return request.route ? 'dynamic' : 'unmatched';
}

export function createHttpMetricsMiddleware(metrics: MetricsService) {
  return (request: Request, response: Response, next: NextFunction): void => {
    // Do not count Prometheus's own polling traffic as ShopFlow user traffic.
    if (request.path === '/metrics') {
      next();
      return;
    }

    const startedAt = process.hrtime.bigint();
    response.once('finish', () => {
      const rawMethod = request.method.toUpperCase();
      const method = ALLOWED_METHODS.has(rawMethod) ? rawMethod : 'OTHER';
      const durationSeconds = Number(process.hrtime.bigint() - startedAt) / 1e9;

      metrics.recordHttpRequest(
        method,
        getRouteLabel(request),
        response.statusCode,
        durationSeconds,
      );
    });

    next();
  };
}
