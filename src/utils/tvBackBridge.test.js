import { setTvBackHandler, dispatchTvBackForTests } from './tvBackBridge';

describe('tvBackBridge', () => {
  afterEach(() => {
    setTvBackHandler(null);
  });

  it('invokes registered handler from __tgTvRequestBack', () => {
    const fn = jest.fn(() => 'handled');
    setTvBackHandler(fn);
    expect(dispatchTvBackForTests()).toBe('handled');
    expect(fn).toHaveBeenCalled();
  });

  it('passes through exit for app close at home', () => {
    setTvBackHandler(() => 'exit');
    expect(dispatchTvBackForTests()).toBe('exit');
  });
});