import browser from 'webextension-polyfill';

const TWITTER_API_PATTERNS = [
  /api\.twitter\.com.*\/graphql\//i,
  /api\.x\.com.*\/graphql\//i,
  /twitter\.com\/i\/api/i,
  /x\.com\/i\/api/i,
];

export function isTwitterApi(url: string): boolean {
  return TWITTER_API_PATTERNS.some((p) => p.test(url));
}

/** Video info extracted from X/Twitter API response JSON */
export interface TwitterVideoInfo {
  videoId: string;
  hlsUrl?: string;
  mp4Variants: { url: string; bitrate: number; resolution?: string }[];
  durationMs?: number;
  thumbnailUrl?: string;
}

/**
 * Walks an arbitrary JSON structure recursively looking for
 * `video_info` objects inside `extended_entities.media[]`.
 * This is robust against X changing their response nesting depth.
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

    // Check if this object is a media entry with video_info.
    // Only match type === 'video' — skip 'animated_gif' which are short
    // looping GIFs converted to tweet_video/*.mp4 (not real videos).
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

        if (!hlsUrl && mp4Variants.length === 0) {
          // No usable video URLs found
        } else {
          // Extract video ID from any URL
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

    // Recurse into all values
    for (const value of Object.values(record)) {
      walk(value);
    }
  }

  walk(json);
  return results;
}

/**
 * Legacy fallback: regex-scan raw JSON text for m3u8 URLs.
 * Used when structured parsing finds nothing (some API responses
 * use different nesting or non-standard formats).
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

// Track video IDs already emitted per tab across API calls
const emittedPerTab = new Map<number, Set<string>>();

export function clearEmittedForTab(tabId: number): void {
  emittedPerTab.delete(tabId);
}

export interface TwitterDetectionResult {
  url: string;
  durationMs?: number;
  thumbnailUrl?: string;
  mp4Variants?: TwitterVideoInfo['mp4Variants'];
}

export function initResponseInterceptor(
  onDetected: (tabId: number, result: TwitterDetectionResult) => void
): void {
  browser.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (!details.tabId || details.tabId < 0) return;
      if (!isTwitterApi(details.url)) return;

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

          const tabEmitted =
            emittedPerTab.get(details.tabId) ?? new Set<string>();
          emittedPerTab.set(details.tabId, tabEmitted);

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
                onDetected(details.tabId, {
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
              onDetected(details.tabId, { url });
            }
          }
        } catch {
          // Not a usable response — ignore
        }
      };
    },
    {
      urls: [
        '*://api.twitter.com/*',
        '*://api.x.com/*',
        '*://twitter.com/i/api/*',
        '*://x.com/i/api/*',
      ],
    },
    ['blocking']
  );
}
