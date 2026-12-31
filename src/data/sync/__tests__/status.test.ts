import { forgetInitialPull, getSyncFlags, resetSyncFlags, setInitialPull, subscribeSyncFlags } from '../status';

describe('first download per Reader (Historia 2.5)', () => {
  afterEach(() => resetSyncFlags());

  it('goes from unknown to failed to done, and done is final', () => {
    const heard: number[] = [];
    const off = subscribeSyncFlags(() => heard.push(1));
    try {
      expect(getSyncFlags().initialPull.a).toBeUndefined();
      setInitialPull('a', { status: 'failed', code: 'sync_network' });
      setInitialPull('a', { status: 'failed', code: 'sync_network' });
      expect(getSyncFlags().initialPull.a).toEqual({ status: 'failed', code: 'sync_network' });
      // Tried again: back to unknown (loading).
      setInitialPull('a', null);
      expect(getSyncFlags().initialPull.a).toBeUndefined();
      setInitialPull('a', { status: 'done' });
      setInitialPull('a', { status: 'failed', code: 'sync_unknown' });
      setInitialPull('a', null);
      expect(getSyncFlags().initialPull.a).toEqual({ status: 'done' });
      expect(getSyncFlags().initialPull.b).toBeUndefined();
      expect(heard).toHaveLength(3);
    } finally {
      off();
    }
  });

  it('forgets even a done first download when the local database is deleted', () => {
    setInitialPull('a', { status: 'done' });
    forgetInitialPull('a');
    expect(getSyncFlags().initialPull.a).toBeUndefined();
  });
});
