import { describe, it, expect } from 'vitest';
import { redditHandler } from '@/background/platforms/reddit';

describe('redditHandler', () => {
  describe('ignorePatterns', () => {
    it('ignores HLS variant playlists', () => {
      const url = 'https://v.redd.it/abc123/HLS_720.m3u8';
      expect(redditHandler.ignorePatterns.some((p) => p.test(url))).toBe(true);
    });

    it('ignores DASH variants', () => {
      const url = 'https://v.redd.it/abc123/DASH_720.mp4';
      expect(redditHandler.ignorePatterns.some((p) => p.test(url))).toBe(true);
    });

    it('ignores preview.redd.it URLs', () => {
      const url = 'https://preview.redd.it/something.mp4';
      expect(redditHandler.ignorePatterns.some((p) => p.test(url))).toBe(true);
    });

    it('does not ignore master playlist', () => {
      const url = 'https://v.redd.it/abc123/HLSPlaylist.m3u8';
      expect(redditHandler.ignorePatterns.some((p) => p.test(url))).toBe(false);
    });
  });

  describe('extractFingerprint', () => {
    it('extracts Reddit video ID', () => {
      expect(redditHandler.extractFingerprint('https://v.redd.it/abc123def/HLSPlaylist.m3u8'))
        .toBe('reddit:abc123def');
    });

    it('extracts ID from MP4 URL', () => {
      expect(redditHandler.extractFingerprint('https://v.redd.it/xyz789/DASH_720.mp4'))
        .toBe('reddit:xyz789');
    });
  });

  describe('matchesTabUrl', () => {
    it('matches reddit.com', () => {
      expect(redditHandler.matchesTabUrl('https://www.reddit.com/r/videos/comments/abc')).toBe(true);
    });

    it('does not match other sites', () => {
      expect(redditHandler.matchesTabUrl('https://twitter.com')).toBe(false);
    });
  });
});
