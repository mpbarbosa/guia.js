/**
 * @jest-environment jsdom
 */

// Mock vue lifecycle hooks (package name — works with jest.unstable_mockModule in .js files)
let mountedCb = null;
let unmountedCb = null;

const refImpl = (initial) => {
  let _v = initial;
  return Object.defineProperty({}, 'value', {
    get: () => _v,
    set: (v) => { _v = v; },
    enumerable: true,
  });
};

jest.unstable_mockModule('vue', () => ({
  __esModule: true,
  ref: jest.fn(refImpl),
  onMounted: jest.fn((cb) => { mountedCb = cb; }),
  onUnmounted: jest.fn((cb) => { unmountedCb = cb; }),
}));

const AddressCacheMod = await import('../../src/data/AddressCache');
const {
  useNavigationHistory,
  startNavigationHistoryRecording,
  __resetNavigationHistoryForTests,
} = await import('../../src/composables/useNavigationHistory');

const AddressCache = AddressCacheMod.default;

function makeAddress({ logradouro = null, bairro = null, municipio = 'São Paulo' } = {}) {
  return { logradouro, bairro, municipio };
}

/** The event AddressCache really sends to its observers. */
function addressEvent(address) {
  return { type: 'addressUpdated', address, cacheSize: 1 };
}

describe('useNavigationHistory', () => {
  let result;
  let mockSubscribe;
  let mockUnsubscribe;
  let capturedObserver;
  let currentAddress;

  function spyCache() {
    jest.spyOn(AddressCache, 'getInstance').mockReturnValue({
      subscribe: mockSubscribe,
      unsubscribe: mockUnsubscribe,
      get currentAddress() { return currentAddress; },
    });
  }

  beforeEach(() => {
    __resetNavigationHistoryForTests();
    mountedCb = null;
    unmountedCb = null;
    capturedObserver = null;
    currentAddress = null;

    mockSubscribe = jest.fn((obs) => { capturedObserver = obs; });
    mockUnsubscribe = jest.fn();
    spyCache();

    result = useNavigationHistory();
  });

  afterEach(() => {
    __resetNavigationHistoryForTests();
    jest.restoreAllMocks();
  });

  it('starts with empty history', () => {
    expect(result.history.value).toEqual([]);
  });

  it('subscribes to AddressCache once, without waiting for the view to mount', () => {
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    useNavigationHistory();
    startNavigationHistoryRecording();
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
  });

  it('keeps recording after the view unmounts', () => {
    mountedCb();
    unmountedCb();
    expect(mockUnsubscribe).not.toHaveBeenCalled();
    capturedObserver.update(addressEvent(makeAddress({ municipio: 'Campinas' })));
    expect(result.history.value).toHaveLength(1);
  });

  it('records from the event AddressCache really sends: { type, address }', () => {
    capturedObserver.update(addressEvent(makeAddress({ municipio: 'Campinas' })));
    expect(result.history.value).toHaveLength(1);
    expect(result.history.value[0].title).toBe('Campinas');
  });

  it('still accepts the legacy { currentAddress } shape', () => {
    capturedObserver.update({ currentAddress: makeAddress({ municipio: 'Campinas' }) });
    expect(result.history.value[0].title).toBe('Campinas');
  });

  it('uses logradouro as title when present', () => {
    capturedObserver.update(addressEvent(makeAddress({ logradouro: 'Av. Paulista', municipio: 'São Paulo' })));
    expect(result.history.value[0].title).toBe('Av. Paulista');
    expect(result.history.value[0].icon).toBe('bi-map-fill');
  });

  it('uses geo icon when only municipio is available', () => {
    capturedObserver.update(addressEvent(makeAddress({ municipio: 'Recife' })));
    expect(result.history.value[0].icon).toBe('bi-geo-alt-fill');
  });

  it('includes bairro in desc when present', () => {
    capturedObserver.update(addressEvent(makeAddress({ bairro: 'Moema', municipio: 'São Paulo' })));
    expect(result.history.value[0].desc).toBe('Moema, São Paulo');
  });

  it('skips duplicate consecutive entries', () => {
    const addr = makeAddress({ logradouro: 'Rua das Flores', municipio: 'Curitiba' });
    capturedObserver.update(addressEvent(addr));
    capturedObserver.update(addressEvent(addr));
    expect(result.history.value).toHaveLength(1);
  });

  it('adds distinct addresses as separate entries, newest first', () => {
    capturedObserver.update(addressEvent(makeAddress({ municipio: 'São Paulo' })));
    capturedObserver.update(addressEvent(makeAddress({ municipio: 'Campinas' })));
    expect(result.history.value.map((e) => e.title)).toEqual(['Campinas', 'São Paulo']);
  });

  it('ignores updates without municipio', () => {
    capturedObserver.update(addressEvent(null));
    capturedObserver.update(addressEvent({ logradouro: 'Rua X', bairro: null, municipio: null }));
    capturedObserver.update(undefined);
    expect(result.history.value).toHaveLength(0);
  });

  it('seeds from currentAddress if already resolved when recording starts', () => {
    __resetNavigationHistoryForTests();
    currentAddress = makeAddress({ municipio: 'Manaus' });
    result = useNavigationHistory();
    expect(result.history.value).toHaveLength(1);
    expect(result.history.value[0].title).toBe('Manaus');
  });

  it('caps history at 20 entries', () => {
    for (let i = 0; i < 25; i++) {
      capturedObserver.update(addressEvent(makeAddress({ municipio: `Cidade ${i}` })));
    }
    expect(result.history.value).toHaveLength(20);
    expect(result.history.value[0].title).toBe('Cidade 24');
  });

  it('durationOf measures each visit until the next one started', () => {
    const t0 = 1_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(t0);
    capturedObserver.update(addressEvent(makeAddress({ municipio: 'A' })));
    nowSpy.mockReturnValue(t0 + 65_000);
    capturedObserver.update(addressEvent(makeAddress({ municipio: 'B' })));
    nowSpy.mockReturnValue(t0 + 65_000 + 3_725_000);
    result.setShowDurations(true); // refreshes the clock
    mountedCb();

    expect(result.durationOf(1)).toBe('00:01:05');
    expect(result.durationOf(0)).toBe('01:02:05');
    unmountedCb();
  });

  it('setShowDurations toggles the flag', () => {
    expect(result.showDurations.value).toBe(false);
    result.setShowDurations(true);
    expect(result.showDurations.value).toBe(true);
  });

  it('formatDuration pads and lets hours exceed 99', () => {
    expect(result.formatDuration(0)).toBe('00:00:00');
    expect(result.formatDuration(360_000_000)).toBe('100:00:00');
  });

  it('formatTime returns "Agora" for very recent timestamps', () => {
    expect(result.formatTime(Date.now())).toBe('Agora');
  });

  it('formatTime returns minute label for timestamps 1-59 minutes ago', () => {
    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    expect(result.formatTime(fiveMinAgo)).toBe('5min atrás');
  });

  it('formatTime returns hour label for timestamps 1-23 hours ago', () => {
    const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
    expect(result.formatTime(twoHoursAgo)).toBe('2h atrás');
  });

  it('formatTime returns "Ontem" for timestamps 24+ hours ago', () => {
    const yesterday = Date.now() - 25 * 60 * 60 * 1000;
    expect(result.formatTime(yesterday)).toBe('Ontem');
  });
});
