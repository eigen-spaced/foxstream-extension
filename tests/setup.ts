import { vi } from 'vitest';

vi.mock('webextension-polyfill', () => ({
  default: {
    webRequest: {
      onBeforeRequest: { addListener: vi.fn() },
      onHeadersReceived: { addListener: vi.fn() },
      filterResponseData: vi.fn(() => ({
        ondata: null,
        onstop: null,
        write: vi.fn(),
        disconnect: vi.fn(),
      })),
    },
    webNavigation: {
      onCommitted: { addListener: vi.fn() },
    },
    tabs: {
      get: vi.fn().mockResolvedValue({ id: 1, url: 'https://example.com' }),
      query: vi.fn().mockResolvedValue([{ id: 1 }]),
      onRemoved: { addListener: vi.fn() },
      onUpdated: { addListener: vi.fn() },
      sendMessage: vi.fn().mockResolvedValue({}),
    },
    runtime: {
      sendMessage: vi.fn().mockResolvedValue(undefined),
      onMessage: { addListener: vi.fn() },
    },
    action: {
      setBadgeText: vi.fn().mockResolvedValue(undefined),
      setBadgeBackgroundColor: vi.fn().mockResolvedValue(undefined),
    },
    storage: {
      local: {
        get: vi.fn().mockResolvedValue({}),
        set: vi.fn().mockResolvedValue(undefined),
      },
    },
  },
}));

if (!globalThis.crypto?.randomUUID) {
  let counter = 0;
  Object.defineProperty(globalThis, 'crypto', {
    value: {
      randomUUID: () => `test-uuid-${++counter}`,
    },
  });
}
