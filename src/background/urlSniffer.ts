import browser from 'webextension-polyfill';
import type { StreamType } from '@/types';

const MEDIA_PATTERNS = [
  /\.m3u8(\?|$)/i,
  /\.mp4(\?|$)/i,
  /\.webm(\?|$)/i,
  /\.mov(\?|$)/i,
  /video\.twimg\.com\/amplify_video/i,
  /\.twitch\.tv.*\.m3u8/i,
  /manifest\.googlevideo\.com/i,
];

const IGNORE_PATTERNS = [
  /\.ts(\?|$)/i,
  /\.vtt(\?|$)/i,
  /\.m3u8.*segment/i,

  // Reddit variant playlists (we want the master HLSPlaylist.m3u8, not HLS_720.m3u8 etc.)
  /v\.redd\.it\/[^/]+\/HLS_\d+/i,
  /v\.redd\.it\/[^/]+\/DASH_/i,

  // Twitter/X CDN — handled entirely by the response interceptor
  /video\.twimg\.com\//i,

  // Twitter animated GIFs (tweet_video/*.mp4) — these are tiny looping clips, not real videos
  /pbs\.twimg\.com\/tweet_video\//i,

  // Reddit preview images/GIFs served as MP4 — not user videos
  /preview\.redd\.it\//i,

  // Generic variant playlist indicators in URL path
  /\/chunklist/i,
  /\/index_\d+/i,
];

// Minimum size in bytes to consider a response as a media file.
// This avoids catching tiny tracking pixels, audio beeps, etc.
const MIN_MEDIA_SIZE = 100_000; // 100KB

// Content types that indicate HTTP media
const MEDIA_CONTENT_TYPES = [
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

export function shouldCapture(url: string): boolean {
  return MEDIA_PATTERNS.some((p) => p.test(url));
}

export function shouldIgnore(url: string): boolean {
  return IGNORE_PATTERNS.some((p) => p.test(url));
}

export function inferStreamType(url: string): StreamType {
  if (/\.m3u8(\?|$)/i.test(url) || /twimg\.com.*amplify_video/i.test(url) || /\.twitch\.tv/i.test(url)) {
    return 'hls';
  }
  if (/\.mp4(\?|$)/i.test(url)) return 'mp4';
  if (/\.webm(\?|$)/i.test(url)) return 'webm';
  if (/\.mov(\?|$)/i.test(url)) return 'mov';
  return 'unknown';
}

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
 * Checks if a Content-Type header value indicates a media file.
 */
export function isMediaContentType(contentType: string): boolean {
  const ct = contentType.toLowerCase().split(';')[0].trim();
  return MEDIA_CONTENT_TYPES.includes(ct);
}

/**
 * Extracts a "video fingerprint" from a URL so that different URLs
 * pointing to the same video (master playlist, variant, mp4 fallback)
 * can be grouped together and deduplicated.
 */
export function extractVideoFingerprint(url: string): string | null {
  const redditMatch = url.match(/v\.redd\.it\/([a-z0-9]+)\//i);
  if (redditMatch) return `reddit:${redditMatch[1]}`;

  const twitterMatch = url.match(/video\.twimg\.com\/[^/]*\/(\d+)\//i);
  if (twitterMatch) return `twitter:${twitterMatch[1]}`;

  if (/\.twitch\.tv/i.test(url)) return `twitch:stream`;

  // Generic CDN fingerprinting: extract the base path (without the filename)
  // from the CDN URL. Many CDNs serve master.m3u8, variant playlists, and
  // direct MP4s from the same directory or with the same path prefix.
  // e.g. https://cdn.example.com/videos/12345/master.m3u8
  //      https://cdn.example.com/videos/12345/720p.m3u8
  //      https://cdn.example.com/videos/12345/video.mp4
  // All share the base: cdn.example.com/videos/12345
  return extractGenericFingerprint(url);
}

/**
 * For generic CDN URLs, extracts a fingerprint from the URL structure.
 * Groups URLs that share the same host + directory path (minus filename).
 */
function extractGenericFingerprint(url: string): string | null {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname;

    // Get the directory portion (everything before the last path segment)
    const lastSlash = path.lastIndexOf('/');
    if (lastSlash <= 0) return null;
    const dir = path.substring(0, lastSlash);

    // Only fingerprint if the directory has some depth (not just root /)
    // and the path looks like it contains an ID or hash
    if (dir.length < 5) return null;

    return `generic:${parsed.host}${dir}`;
  } catch {
    return null;
  }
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
  // Catches media served without file extensions in the URL (common with CDNs).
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
