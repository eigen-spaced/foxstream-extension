import type { Platform, StreamType } from '@/types';

export interface PlatformDetectionResult {
  url: string;
  durationMs?: number;
  thumbnailUrl?: string;
  mp4Variants?: { url: string; bitrate: number; resolution?: string }[];
}

export interface PlatformHandler {
  /** Platform identifier */
  name: Platform;

  /** URL patterns this handler captures (for webRequest.onBeforeRequest) */
  capturePatterns: RegExp[];

  /** URL patterns to ignore (sub-playlists, CDN noise) */
  ignorePatterns: RegExp[];

  /** Extract a dedup fingerprint from a URL, or null if not applicable */
  extractFingerprint(url: string): string | null;

  /** Infer stream type from a URL. Return null to defer to generic inference. */
  inferStreamType?(url: string): StreamType | null;

  /** Whether this handler owns a given tab URL (for platform detection) */
  matchesTabUrl(url: string): boolean;

  /**
   * Optional response body interceptor config.
   * If present, the handler intercepts API responses (e.g. Twitter GraphQL).
   */
  responseInterceptor?: {
    /** webRequest URL filter patterns (e.g. '*://api.x.com/*') */
    urlPatterns: string[];
    /** Finer-grained URL matching within the filter */
    apiMatchPatterns: RegExp[];
    /** Parse a response body and return detected videos */
    parseResponse(tabId: number, text: string): PlatformDetectionResult[];
  };
}
