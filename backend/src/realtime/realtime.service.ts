import { Injectable, MessageEvent } from '@nestjs/common';
import { Observable, Subject, interval, map, merge } from 'rxjs';

export type RealtimeTopic =
  | 'chat'
  | 'appointments'
  | 'repair_jobs'
  | 'estimates'
  | 'users'
  | 'settings';

export type RealtimePayload = {
  topic: RealtimeTopic;
  action?: string;
  entityId?: string;
  at: string;
};

@Injectable()
export class RealtimeService {
  private readonly events$ = new Subject<RealtimePayload>();

  emit(topic: RealtimeTopic, action?: string, entityId?: string) {
    this.events$.next({
      topic,
      action,
      entityId,
      at: new Date().toISOString(),
    });
  }

  stream(): Observable<MessageEvent> {
    const updates$ = this.events$.asObservable().pipe(
      map((payload) => ({
        type: 'update',
        data: payload,
      })),
    );
    const heartbeat$ = interval(25_000).pipe(
      map(() => ({
        type: 'ping',
        data: { at: new Date().toISOString() },
      })),
    );
    return merge(updates$, heartbeat$);
  }
}
