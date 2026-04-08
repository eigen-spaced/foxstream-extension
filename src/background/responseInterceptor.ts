import browser from 'webextension-polyfill';
import { platformHandlers, type PlatformDetectionResult } from './platforms';

// Re-export for backwards compatibility with background/index.ts
export type { PlatformDetectionResult as TwitterDetectionResult } from './platforms';
export { clearEmittedForTab } from './platforms';

/**
 * Initializes response body interceptors for all platform handlers
 * that define a responseInterceptor config.
 */
export function initResponseInterceptor(
  onDetected: (tabId: number, result: PlatformDetectionResult) => void
): void {
  for (const handler of platformHandlers) {
    const interceptor = handler.responseInterceptor;
    if (!interceptor) continue;

    browser.webRequest.onBeforeRequest.addListener(
      (details) => {
        if (!details.tabId || details.tabId < 0) return;
        if (!interceptor.apiMatchPatterns.some((p) => p.test(details.url))) return;

        const filter = browser.webRequest.filterResponseData(details.requestId);
        const chunks: ArrayBuffer[] = [];

        filter.ondata = (event: { data: ArrayBuffer }) => {
          chunks.push(event.data);
          filter.write(event.data);
        };

        filter.onstop = () => {
          filter.disconnect();
          try {
            const totalLength = chunks.reduce((acc, c) => acc + c.byteLength, 0);
            const combined = new Uint8Array(totalLength);
            let offset = 0;
            for (const chunk of chunks) {
              combined.set(new Uint8Array(chunk), offset);
              offset += chunk.byteLength;
            }
            const text = new TextDecoder().decode(combined);

            const results = interceptor.parseResponse(details.tabId, text);
            for (const result of results) {
              onDetected(details.tabId, result);
            }
          } catch {
            // Not a usable response — ignore
          }
        };
      },
      { urls: interceptor.urlPatterns },
      ['blocking']
    );
  }
}
