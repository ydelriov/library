import { getSyncFlags, resetSyncFlags, setInitialPull, subscribeSyncFlags } from '../status';

describe('first download per Reader (Historia 2.5)', () => {
  afterEach(() => resetSyncFlags());

  it('goes from unknown to failed to done, and done is final', () => {
    const heard: number[] = [];
    const off = subscribeSyncFlags(() => heard.push(1));
    try {
      expect(getSyncFlags().initialPull.a).toBeUndefined();
      setInitialPull('a', 'failed');
      expect(getSyncFlags().initialPull.a).toBe('failed');
      // Tried again: back to unknown (loading).
      setInitialPull('a', null);
      expect(getSyncFlags().initialPull.a).toBeUndefined();
      setInitialPull('a', 'done');
      setInitialPull('a', 'failed');
      setInitialPull('a', null);
      expect(getSyncFlags().initialPull.a).toBe('done');
      expect(getSyncFlags().initialPull.b).toBeUndefined();
      expect(heard).toHaveLength(3);
    } finally {
      off();
    }
  });
});
