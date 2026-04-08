import browser from 'webextension-polyfill';
import type { StreamType } from '@/types';
import { platformHandlers } from './platforms';
import { isMediaContentType, inferStreamTypeFromContentType } from './platforms/generic';

// Minimum size in bytes to consider a response as a media file.
const MIN_MEDIA_SIZE = 100_000; // 100KB

// --- Aggregated pattern helpers ---

const allCapturePatterns = platformHandlers.flatMap((h) => h.capturePatterns);
const allIgnorePatterns = platformHandlers.flatMap((h) => h.ignorePatterns);

export function shouldCapture(url: string): boolean {
  return allCapturePatterns.some((p) => p.test(url));
}

export function shouldIgnore(url: string): boolean {
  return allIgnorePatterns.some((p) => p.test(url));
}

export function inferStreamType(url: string): StreamType {
  for (const handler of platformHandlers) {
    if (handler.inferStreamType) {
      const result = handler.inferStreamType(url);
      if (result) return result;
    }
  }
  return 'unknown';
}

export { inferStreamTypeFromContentType, isMediaContentType };

/**
 * Extracts a "video fingerprint" from a URL so that different URLs
 * pointing to the same video can be grouped and deduplicated.
 * Iterates platform handlers in order; first non-null match wins.
 */
export function extractVideoFingerprint(url: string): string | null {
  for (const handler of platformHandlers) {
    const fp = handler.extractFingerprint(url);
    if (fp) return fp;
  }
  return null;
}

export interface HttpMediaInfo {
  url: string;
  contentType: string;
  contentLength?: number;
  streamType: StreamType;
}

export function initUrlSniffer(
  onDetected: (tabId: number, url: string) => void,
  onHttpMedia?: (tabId: number, info: HttpMediaInfo) => void
): void {
  // Layer A1: URL pattern matching on request URLs
  browser.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (!details.tabId || details.tabId < 0) return;
      if (details.type === 'xmlhttprequest' || details.type === 'media' || details.type === 'other') {
        if (shouldIgnore(details.url)) return;
        if (shouldCapture(details.url)) {
          onDetected(details.tabId, details.url);
        }
      }
    },
    { urls: ['<all_urls>'] },
    []
  );

  // Layer A2: Content-Type based detection on response headers.
  if (onHttpMedia) {
    browser.webRequest.onHeadersReceived.addListener(
      (details) => {
        if (!details.tabId || details.tabId < 0) return;
        if (details.type !== 'xmlhttprequest' && details.type !== 'media' && details.type !== 'other') return;

        // Skip URLs we already caught by pattern
        if (!shouldIgnore(details.url) && shouldCapture(details.url)) return;

        const headers = details.responseHeaders;
        if (!headers) return;

        let contentType = '';
        let contentLength = 0;

        for (const h of headers) {
          const name = h.name.toLowerCase();
          if (name === 'content-type' && h.value) {
            contentType = h.value;
          }
          if (name === 'content-length' && h.value) {
            contentLength = parseInt(h.value, 10) || 0;
          }
        }

        if (!contentType || !isMediaContentType(contentType)) return;

        // Skip tiny files (tracking pixels, short audio beeps, etc.)
        if (contentLength > 0 && contentLength < MIN_MEDIA_SIZE) return;

        // Skip if this URL is in the ignore list
        if (shouldIgnore(details.url)) return;

        const streamType = inferStreamTypeFromContentType(contentType);

        onHttpMedia(details.tabId, {
          url: details.url,
          contentType: contentType.split(';')[0].trim(),
          contentLength: contentLength || undefined,
          streamType,
        });
      },
      { urls: ['<all_urls>'] },
      ['responseHeaders']
    );
  }
}
