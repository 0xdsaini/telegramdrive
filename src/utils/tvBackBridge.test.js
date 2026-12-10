import { setTvBackHandler, dispatchTvBackForTests } from './tvBackBridge';

describe('tvBackBridge', () => {
  afterEach(() => {
    setTvBackHandler(null);
  });

  it('invokes registered handler from __tgTvRequestBack', () => {
    const fn = jest.fn(() => true);
    setTvBackHandler(fn);
    expect(dispatchTvBackForTests()).toBe(true);
    expect(fn).toHaveBeenCalled();
  });
});