import type { StreamType } from '@/types';
import type { PlatformHandler } from './types';

// Content types that indicate HTTP media
export const MEDIA_CONTENT_TYPES = [
  'video/mp4',
  'video/webm',
  'video/ogg',
  'video/quicktime',
  'video/x-matroska',
  'video/x-flv',
  'video/avi',
  'video/mpeg',
  'audio/mpeg',
  'audio/mp4',
  'audio/ogg',
  'audio/webm',
  'audio/aac',
  'audio/flac',
  'audio/wav',
  'audio/x-m4a',
  'application/vnd.apple.mpegurl',
  'application/x-mpegurl',
  'application/dash+xml',
];

/**
 * Checks if a Content-Type header value indicates a media file.
 */
export function isMediaContentType(contentType: string): boolean {
  const ct = contentType.toLowerCase().split(';')[0].trim();
  return MEDIA_CONTENT_TYPES.includes(ct);
}

/**
 * Infer stream type from a Content-Type header value.
 */
export function inferStreamTypeFromContentType(contentType: string): StreamType {
  const ct = contentType.toLowerCase();
  if (ct.includes('mpegurl') || ct.includes('apple.mpegurl')) return 'hls';
  if (ct.includes('video/mp4') || ct.includes('audio/mp4')) return 'mp4';
  if (ct.includes('video/webm') || ct.includes('audio/webm')) return 'webm';
  if (ct.includes('video/quicktime')) return 'mov';
  if (ct.includes('video/') || ct.includes('audio/')) return 'unknown';
  return 'unknown';
}

/**
 * For generic CDN URLs, extracts a fingerprint from the URL structure.
 * Groups URLs that share the same host + directory path (minus filename).
 */
function extractGenericFingerprint(url: string): string | null {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname;

    const lastSlash = path.lastIndexOf('/');
    if (lastSlash <= 0) return null;
    const dir = path.substring(0, lastSlash);

    // Only fingerprint if the directory has some depth
    if (dir.length < 5) return null;

    return `generic:${parsed.host}${dir}`;
  } catch {
    return null;
  }
}

export const genericHandler: PlatformHandler = {
  name: 'generic',

  capturePatterns: [
    /\.m3u8(\?|$)/i,
    /\.mp4(\?|$)/i,
    /\.webm(\?|$)/i,
    /\.mov(\?|$)/i,
    /manifest\.googlevideo\.com/i,
  ],

  ignorePatterns: [
    /\.ts(\?|$)/i,
    /\.vtt(\?|$)/i,
    /\.m3u8.*segment/i,
    // Generic variant playlist indicators in URL path
    /\/chunklist/i,
    /\/index_\d+/i,
  ],

  extractFingerprint(url: string): string | null {
    return extractGenericFingerprint(url);
  },

  inferStreamType(url: string): StreamType | null {
    if (/\.m3u8(\?|$)/i.test(url)) return 'hls';
    if (/\.mp4(\?|$)/i.test(url)) return 'mp4';
    if (/\.webm(\?|$)/i.test(url)) return 'webm';
    if (/\.mov(\?|$)/i.test(url)) return 'mov';
    return null;
  },

  matchesTabUrl(_url: string): boolean {
    // Generic handler matches everything as fallback — but it's checked last
    // so platform-specific handlers take precedence
    return false;
  },
};
