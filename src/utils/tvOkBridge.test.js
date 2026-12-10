import { setTvOkHandler, dispatchTvOkForTests } from './tvOkBridge';

describe('tvOkBridge', () => {
  afterEach(() => {
    setTvOkHandler(null);
  });

  it('invokes registered handler from __tgTvRequestOk', () => {
    const fn = jest.fn(() => true);
    setTvOkHandler(fn);
    expect(dispatchTvOkForTests()).toBe(true);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});