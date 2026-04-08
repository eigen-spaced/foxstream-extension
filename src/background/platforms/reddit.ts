import type { PlatformHandler } from './types';

export const redditHandler: PlatformHandler = {
  name: 'reddit',

  capturePatterns: [],

  ignorePatterns: [
    // Reddit variant playlists (we want the master HLSPlaylist.m3u8, not HLS_720.m3u8 etc.)
    /v\.redd\.it\/[^/]+\/HLS_\d+/i,
    /v\.redd\.it\/[^/]+\/DASH_/i,
    // Reddit preview images/GIFs served as MP4 — not user videos
    /preview\.redd\.it\//i,
  ],

  extractFingerprint(url: string): string | null {
    const match = url.match(/v\.redd\.it\/([a-z0-9]+)\//i);
    return match ? `reddit:${match[1]}` : null;
  },

  matchesTabUrl(url: string): boolean {
    return /reddit\.com/i.test(url);
  },
};
