import { describe, expect, it } from 'vitest';
import { RealtimeService } from './realtime.service.js';

describe('chat SSE routing', () => {
  it('sends content-free refreshes to participants, including advisors only on team threads', () => {
    const live = new RealtimeService();
    const seen: string[] = [];
    const subscriptions = [
      'customer',
      'other',
      'mechanic',
      'service_advisor',
      'admin',
    ].map((role) =>
      live.stream({ userId: role, role }).subscribe((event) => {
        expect(event.data).toEqual({ topic: 'chat', at: expect.any(String) });
        seen.push(role);
      }),
    );
    try {
      live.chatChanged(['customer', 'mechanic'], false);
      expect(seen.splice(0)).toEqual(['customer', 'mechanic']);
      live.chatChanged(['customer'], true);
      expect(seen.splice(0)).toEqual(['customer', 'service_advisor']);
      live.chatChanged(['mechanic'], true);
      expect(seen).toEqual(['mechanic', 'service_advisor']);
    } finally {
      subscriptions.forEach((s) => s.unsubscribe());
    }
  });
});
