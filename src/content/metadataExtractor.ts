import browser from 'webextension-polyfill';
import type { PageMetadata } from '@/types';

export function extractTitle(): string {
  return (
    document.querySelector('meta[property="og:title"]')?.getAttribute('content') ??
    document.querySelector('meta[name="twitter:title"]')?.getAttribute('content') ??
    document.title ??
    ''
  );
}

export function extractThumbnail(): string | undefined {
  // Standard meta tags
  const ogImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content');
  if (ogImage) return ogImage;

  const twitterImage = document.querySelector('meta[name="twitter:image"]')?.getAttribute('content');
  if (twitterImage) return twitterImage;

  // Reddit: video poster attribute or thumbnail image in the post
  const videoPoster = document.querySelector('video[poster]')?.getAttribute('poster');
  if (videoPoster) return videoPoster;

  // Reddit shreddit player thumbnail
  const shredditThumb = document.querySelector('shreddit-player img')?.getAttribute('src')
    ?? document.querySelector('shreddit-player-2 img')?.getAttribute('src');
  if (shredditThumb) return shredditThumb;

  // Generic: look for video thumbnail/poster in common patterns
  const sourceImg = document.querySelector('[data-testid="videoPlayer"] img')?.getAttribute('src')
    ?? document.querySelector('.video-player img')?.getAttribute('src');
  if (sourceImg) return sourceImg;

  return undefined;
}

export function extractDuration(): number | undefined {
  const raw = document
    .querySelector('meta[property="video:duration"]')
    ?.getAttribute('content');
  if (raw) {
    const parsed = parseInt(raw, 10);
    if (!isNaN(parsed)) return parsed;
  }

  const video = document.querySelector('video');
  if (video && isFinite(video.duration) && video.duration > 0) {
    return Math.round(video.duration);
  }

  return undefined;
}

browser.runtime.onMessage.addListener(
  (msg: unknown, _sender, sendResponse): true => {
    if (
      msg &&
      typeof msg === 'object' &&
      'type' in msg &&
      (msg as Record<string, unknown>).type === 'GET_PAGE_METADATA'
    ) {
      const metadata: PageMetadata = {
        title: extractTitle(),
        thumbnailUrl: extractThumbnail(),
        durationSeconds: extractDuration(),
      };
      sendResponse(metadata);
    }
    return true;
  }
);
