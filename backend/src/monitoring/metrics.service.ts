import { Injectable } from '@nestjs/common';
import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from '@prometheus-io/client';

const HTTP_LABELS = ['method', 'route', 'status_code'] as const;
type HttpMetricLabel = (typeof HTTP_LABELS)[number];

@Injectable()
export class MetricsService {
  readonly registry = new Registry();
  readonly httpRequestsTotal: Counter<HttpMetricLabel>;
  readonly httpRequestDurationSeconds: Histogram<HttpMetricLabel>;

  constructor() {
    this.httpRequestsTotal = new Counter<HttpMetricLabel>({
      name: 'shopflow_http_requests_total',
      help: 'Total HTTP requests handled by the ShopFlow API.',
      labelNames: [...HTTP_LABELS],
      registers: [this.registry],
    });

    this.httpRequestDurationSeconds = new Histogram<HttpMetricLabel>({
      name: 'shopflow_http_request_duration_seconds',
      help: 'ShopFlow API HTTP request duration in seconds.',
      labelNames: [...HTTP_LABELS],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers: [this.registry],
    });

    new Gauge({
      name: 'shopflow_api_process_rss_bytes',
      help: 'Resident memory used by the ShopFlow Node.js process in bytes.',
      registers: [this.registry],
      collect() {
        this.set(process.memoryUsage().rss);
      },
    });

    collectDefaultMetrics({
      register: this.registry,
      prefix: 'shopflow_',
    });
  }

  recordHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void {
    const labels = {
      method,
      route,
      status_code: String(statusCode),
    };

    this.httpRequestsTotal.inc(labels);
    this.httpRequestDurationSeconds.observe(labels, durationSeconds);
  }

  get contentType(): string {
    return this.registry.contentType;
  }

  getMetricsText(): Promise<string> {
    return this.registry.metrics();
  }
}
