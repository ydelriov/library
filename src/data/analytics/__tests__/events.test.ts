import { ANALYTICS_EVENT_NAMES, isAnalyticsEnabled, setAnalyticsTransport, track } from '../events';

const KEY = process.env.EXPO_PUBLIC_POSTHOG_KEY;

afterEach(() => {
  setAnalyticsTransport(null);
  if (KEY === undefined) delete process.env.EXPO_PUBLIC_POSTHOG_KEY;
  else process.env.EXPO_PUBLIC_POSTHOG_KEY = KEY;
});

describe('analytics events', () => {
  it('declares snake_case event names', () => {
    for (const name of ANALYTICS_EVENT_NAMES) expect(name).toMatch(/^[a-z]+(_[a-z]+)*$/);
  });

  it('sends nothing without EXPO_PUBLIC_POSTHOG_KEY, even with a transport', () => {
    delete process.env.EXPO_PUBLIC_POSTHOG_KEY;
    const transport = jest.fn();
    setAnalyticsTransport(transport);
    expect(isAnalyticsEnabled()).toBe(false);
    track('catalog_lookup_completed', { source: 'cache', duration_ms: 120, trigger: 'typed' });
    expect(transport).not.toHaveBeenCalled();
  });

  it('sends nothing with the key but no transport (PostHog not wired yet)', () => {
    process.env.EXPO_PUBLIC_POSTHOG_KEY = 'phc_test';
    expect(() => track('catalog_lookup_completed', { source: 'google', duration_ms: 1, trigger: 'typed' })).not.toThrow();
  });

  it('sends the event with its codes and numbers when the key and a transport exist', () => {
    process.env.EXPO_PUBLIC_POSTHOG_KEY = 'phc_test';
    const transport = jest.fn();
    setAnalyticsTransport(transport);
    track('catalog_lookup_completed', { source: 'none', duration_ms: 950, error_code: 'catalog_network', trigger: 'typed' });
    expect(transport).toHaveBeenCalledWith('catalog_lookup_completed', {
      source: 'none',
      duration_ms: 950,
      error_code: 'catalog_network',
      trigger: 'typed',
    });
  });

  it('never throws when the transport fails', () => {
    process.env.EXPO_PUBLIC_POSTHOG_KEY = 'phc_test';
    setAnalyticsTransport(() => {
      throw new Error('offline');
    });
    expect(() => track('catalog_lookup_completed', { source: 'cache', duration_ms: 3, trigger: 'typed' })).not.toThrow();
  });
});
