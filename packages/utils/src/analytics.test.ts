import { describe, expect, it, vi } from 'vitest';
import { cleanProps, createAnalytics, newDeviceId } from './index';

describe('analytics', () => {
  it('keeps only short, safe properties', () => {
    expect(cleanProps({ event_id: 'abc', count: 3, free: true, 'Bad Key': 'x', name: 'y'.repeat(100), missing: undefined })).toEqual({
      event_id: 'abc',
      count: 3,
      free: true,
      name: 'y'.repeat(64),
    });
  });

  it('makes random device ids', () => {
    expect(newDeviceId()).toMatch(/^d_[a-z0-9]{22}$/);
    expect(newDeviceId()).not.toBe(newDeviceId());
  });

  it('sends nothing without a key or when switched off', async () => {
    const fetchImpl = vi.fn();
    const off = createAnalytics({ apiKey: undefined, host: 'https://eu.i.posthog.com', deviceId: () => 'd_x', enabled: () => true, platform: 'web', fetchImpl });
    off.track('app_opened');
    await off.flush();
    const optedOut = createAnalytics({ apiKey: 'phc_x', host: 'https://eu.i.posthog.com', deviceId: () => 'd_x', enabled: () => false, platform: 'web', fetchImpl });
    optedOut.track('app_opened');
    await optedOut.flush();
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(off.configured).toBe(false);
  });

  it('batches anonymous events', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    const a = createAnalytics({ apiKey: 'phc_x', host: 'https://eu.i.posthog.com/', deviceId: () => 'd_abc', enabled: () => true, platform: 'android', fetchImpl, batchSize: 2 });
    a.track('event_viewed', { event_id: 'e1' });
    expect(fetchImpl).not.toHaveBeenCalled();
    a.track('event_saved', { event_id: 'e1' });
    await Promise.resolve();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://eu.i.posthog.com/batch/');
    const body = JSON.parse(init.body);
    expect(body.batch).toHaveLength(2);
    expect(body.batch[0]).toMatchObject({ event: 'event_viewed', distinct_id: 'd_abc', properties: { event_id: 'e1', platform: 'android', $process_person_profile: false } });
  });
});
