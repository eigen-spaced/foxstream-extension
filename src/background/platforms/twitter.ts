import type { PlatformHandler, PlatformDetectionResult } from './types';

// --- Twitter video extraction logic ---

interface TwitterVideoInfo {
  videoId: string;
  hlsUrl?: string;
  mp4Variants: { url: string; bitrate: number; resolution?: string }[];
  durationMs?: number;
  thumbnailUrl?: string;
}

/**
 * Walks an arbitrary JSON structure recursively looking for
 * `video_info` objects inside `extended_entities.media[]`.
 * Robust against X changing their response nesting depth.
 */
export function extractTwitterVideos(json: unknown): TwitterVideoInfo[] {
  const results: TwitterVideoInfo[] = [];
  const seenIds = new Set<string>();

  function walk(obj: unknown): void {
    if (obj === null || obj === undefined || typeof obj !== 'object') return;

    if (Array.isArray(obj)) {
      for (const item of obj) walk(item);
      return;
    }

    const record = obj as Record<string, unknown>;

    if (
      record.video_info &&
      typeof record.video_info === 'object' &&
      record.type === 'video'
    ) {
      const videoInfo = record.video_info as Record<string, unknown>;
      const variants = videoInfo.variants;

      if (Array.isArray(variants)) {
        let hlsUrl: string | undefined;
        const mp4Variants: TwitterVideoInfo['mp4Variants'] = [];

        for (const v of variants) {
          if (!v || typeof v !== 'object') continue;
          const variant = v as Record<string, unknown>;
          const url = variant.url as string | undefined;
          if (!url) continue;

          if (variant.content_type === 'application/x-mpegURL') {
            hlsUrl = url;
          } else if (
            variant.content_type === 'video/mp4' &&
            typeof variant.bitrate === 'number'
          ) {
            const resMatch = url.match(/\/vid\/(?:avc1\/)?(\d+x\d+)\//);
            mp4Variants.push({
              url,
              bitrate: variant.bitrate as number,
              resolution: resMatch ? resMatch[1] : undefined,
            });
          }
        }

        if (hlsUrl || mp4Variants.length > 0) {
          const anyUrl = hlsUrl ?? mp4Variants[0]?.url ?? '';
          const idMatch = anyUrl.match(
            /video\.twimg\.com\/[^/]*\/(\d+)\//i
          );
          const videoId = idMatch ? idMatch[1] : anyUrl;

          if (!seenIds.has(videoId)) {
            seenIds.add(videoId);
            results.push({
              videoId,
              hlsUrl,
              mp4Variants: mp4Variants.sort((a, b) => b.bitrate - a.bitrate),
              durationMs: typeof videoInfo.duration_millis === 'number'
                ? videoInfo.duration_millis
                : undefined,
              thumbnailUrl: typeof record.media_url_https === 'string'
                ? record.media_url_https
                : undefined,
            });
          }
        }
      }
    }

    for (const value of Object.values(record)) {
      walk(value);
    }
  }

  walk(json);
  return results;
}

/**
 * Legacy fallback: regex-scan raw JSON text for m3u8 URLs.
 */
export function extractM3u8UrlsFromJson(text: string): string[] {
  const matches = text.match(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/gi) ?? [];
  const unique = [...new Set(matches)];
  const filtered = unique.filter(
    (url) => !url.includes('seg-') && !url.includes('chunk')
  );

  const videoGroups = new Map<string, string>();
  const nonTwitter: string[] = [];

  for (const url of filtered) {
    const idMatch = url.match(/video\.twimg\.com\/[^/]*\/(\d+)\//i);
    if (idMatch) {
      const id = idMatch[1];
      const existing = videoGroups.get(id);
      if (!existing || url.split('/').length < existing.split('/').length) {
        videoGroups.set(id, url);
      }
    } else {
      nonTwitter.push(url);
    }
  }

  return [...videoGroups.values(), ...nonTwitter];
}

// --- Per-tab dedup state ---

const emittedPerTab = new Map<number, Set<string>>();

export function clearEmittedForTab(tabId: number): void {
  emittedPerTab.delete(tabId);
}

// --- Platform handler ---

const TWITTER_API_PATTERNS = [
  /api\.twitter\.com.*\/graphql\//i,
  /api\.x\.com.*\/graphql\//i,
  /twitter\.com\/i\/api/i,
  /x\.com\/i\/api/i,
];

export const twitterHandler: PlatformHandler = {
  name: 'twitter',

  capturePatterns: [
    /video\.twimg\.com\/amplify_video/i,
  ],

  ignorePatterns: [
    // All video.twimg.com URLs — Twitter detection is handled by the response interceptor
    /video\.twimg\.com\//i,
    // Twitter animated GIFs (tweet_video/*.mp4) — tiny looping clips
    /pbs\.twimg\.com\/tweet_video\//i,
  ],

  extractFingerprint(url: string): string | null {
    const match = url.match(/video\.twimg\.com\/[^/]*\/(\d+)\//i);
    return match ? `twitter:${match[1]}` : null;
  },

  matchesTabUrl(url: string): boolean {
    return /twitter\.com|x\.com/i.test(url);
  },

  responseInterceptor: {
    urlPatterns: [
      '*://api.twitter.com/*',
      '*://api.x.com/*',
      '*://twitter.com/i/api/*',
      '*://x.com/i/api/*',
    ],

    apiMatchPatterns: TWITTER_API_PATTERNS,

    parseResponse(tabId: number, text: string): PlatformDetectionResult[] {
      const results: PlatformDetectionResult[] = [];
      const tabEmitted = emittedPerTab.get(tabId) ?? new Set<string>();
      emittedPerTab.set(tabId, tabEmitted);

      // Try structured JSON parsing first
      let foundAny = false;
      try {
        const json = JSON.parse(text);
        const videos = extractTwitterVideos(json);
        for (const video of videos) {
          if (tabEmitted.has(video.videoId)) continue;
          tabEmitted.add(video.videoId);

          const url = video.hlsUrl ?? video.mp4Variants[0]?.url;
          if (url) {
            foundAny = true;
            results.push({
              url,
              durationMs: video.durationMs,
              thumbnailUrl: video.thumbnailUrl,
              mp4Variants: video.mp4Variants,
            });
          }
        }
      } catch {
        // JSON parse failed — fall through to regex
      }

      // Regex fallback if structured parsing found nothing
      if (!foundAny) {
        const urls = extractM3u8UrlsFromJson(text);
        for (const url of urls) {
          const idMatch = url.match(
            /video\.twimg\.com\/[^/]*\/(\d+)\//i
          );
          const videoId = idMatch ? idMatch[1] : url;
          if (tabEmitted.has(videoId)) continue;
          tabEmitted.add(videoId);
          results.push({ url });
        }
      }

      return results;
    },
  },
};
