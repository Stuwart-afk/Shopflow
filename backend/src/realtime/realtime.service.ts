import { Injectable, MessageEvent } from '@nestjs/common';
import { Observable, Subject, interval, filter, map, merge } from 'rxjs';

export type RealtimeTopic =
  'chat' | 'appointments' | 'repair_jobs' | 'estimates' | 'users' | 'settings';

export type RealtimePayload = {
  topic: RealtimeTopic;
  action?: string;
  entityId?: string;
  at: string;
};

@Injectable()
export class RealtimeService {
  private readonly events$ = new Subject<RealtimePayload>();

  emit(topic: Exclude<RealtimeTopic, 'chat'>, action?: string, entityId?: string) {
    this.events$.next({
      topic,
      action,
      entityId,
      at: new Date().toISOString(),
    });
  }

  private readonly chat$ = new Subject<{
    users: string[];
    advisors: boolean;
  }>();
  chatChanged(users: string[], advisors: boolean) {
    this.chat$.next({ users, advisors });
  }
  stream(actor: { userId: string; role: string }): Observable<MessageEvent> {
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
    const chatUpdates$ = this.chat$.pipe(
      filter(
        ({ users, advisors }) =>
          users.includes(actor.userId) ||
          (advisors && actor.role === 'service_advisor'),
      ),
      map(() => ({
        type: 'update',
        data: { topic: 'chat', at: new Date().toISOString() },
      })),
    );
    return merge(updates$, heartbeat$, chatUpdates$);
  }
}
