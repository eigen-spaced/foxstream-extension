import type { StreamType } from '@/types';
import type { PlatformHandler } from './types';

export const twitchHandler: PlatformHandler = {
  name: 'twitch',

  capturePatterns: [
    /\.twitch\.tv.*\.m3u8/i,
  ],

  ignorePatterns: [],

  extractFingerprint(url: string): string | null {
    if (/\.twitch\.tv/i.test(url)) return 'twitch:stream';
    return null;
  },

  inferStreamType(url: string): StreamType | null {
    if (/\.twitch\.tv/i.test(url)) return 'hls';
    return null;
  },

  matchesTabUrl(url: string): boolean {
    return /twitch\.tv/i.test(url);
  },
};
