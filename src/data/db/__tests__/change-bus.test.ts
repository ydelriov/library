import { emitTableChange, onTableChange } from '../change-bus';

describe('change bus', () => {
  it('tells the listeners of a table until they unsubscribe', () => {
    const listener = jest.fn();
    const off = onTableChange('profiles', listener);
    emitTableChange('profiles');
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    emitTableChange('profiles');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps telling the rest when a listener fails', () => {
    const broken = jest.fn(() => {
      throw new Error('boom');
    });
    const listener = jest.fn();
    const offBroken = onTableChange('profiles', broken);
    const off = onTableChange('profiles', listener);
    expect(() => emitTableChange('profiles')).not.toThrow();
    expect(listener).toHaveBeenCalledTimes(1);
    offBroken();
    off();
  });

  it('lets a listener unsubscribe while being told', () => {
    const second = jest.fn();
    const off = onTableChange('profiles', () => off());
    const offSecond = onTableChange('profiles', second);
    emitTableChange('profiles');
    expect(second).toHaveBeenCalledTimes(1);
    offSecond();
  });
});
