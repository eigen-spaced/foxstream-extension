import { describe, it, expect } from 'vitest';
import { twitterHandler, clearEmittedForTab } from '@/background/platforms/twitter';

describe('twitterHandler', () => {
  describe('capturePatterns', () => {
    it('captures amplify_video URLs', () => {
      const url = 'https://video.twimg.com/amplify_video/123/pl/master.m3u8';
      expect(twitterHandler.capturePatterns.some((p) => p.test(url))).toBe(true);
    });
  });

  describe('ignorePatterns', () => {
    it('ignores video.twimg.com URLs', () => {
      const url = 'https://video.twimg.com/ext_tw_video/123/pu/vid/720x720/abc.mp4';
      expect(twitterHandler.ignorePatterns.some((p) => p.test(url))).toBe(true);
    });

    it('ignores tweet_video animated GIFs', () => {
      const url = 'https://pbs.twimg.com/tweet_video/abc123.mp4';
      expect(twitterHandler.ignorePatterns.some((p) => p.test(url))).toBe(true);
    });
  });

  describe('extractFingerprint', () => {
    it('extracts Twitter video ID from twimg URL', () => {
      expect(twitterHandler.extractFingerprint(
        'https://video.twimg.com/ext_tw_video/567972074346807296/pu/vid/720x720/abc.mp4'
      )).toBe('twitter:567972074346807296');
    });
  });

  describe('matchesTabUrl', () => {
    it('matches twitter.com', () => {
      expect(twitterHandler.matchesTabUrl('https://twitter.com/user/status/123')).toBe(true);
    });

    it('matches x.com', () => {
      expect(twitterHandler.matchesTabUrl('https://x.com/user/status/123')).toBe(true);
    });

    it('does not match other sites', () => {
      expect(twitterHandler.matchesTabUrl('https://reddit.com')).toBe(false);
    });
  });

  describe('responseInterceptor.parseResponse', () => {
    it('extracts video from structured API response', () => {
      clearEmittedForTab(1);
      const json = JSON.stringify({
        media: [{
          type: 'video',
          media_url_https: 'https://pbs.twimg.com/thumb.jpg',
          video_info: {
            duration_millis: 5000,
            variants: [
              { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/999/pu/pl/master.m3u8' },
              { content_type: 'video/mp4', bitrate: 2000000, url: 'https://video.twimg.com/ext_tw_video/999/pu/vid/720x720/abc.mp4' },
            ],
          },
        }],
      });

      const results = twitterHandler.responseInterceptor!.parseResponse(1, json);
      expect(results).toHaveLength(1);
      expect(results[0].url).toContain('master.m3u8');
      expect(results[0].durationMs).toBe(5000);
      expect(results[0].thumbnailUrl).toContain('pbs.twimg.com');
    });

    it('deduplicates across calls for same tab', () => {
      clearEmittedForTab(2);
      const json = JSON.stringify({
        media: [{
          type: 'video',
          video_info: {
            variants: [
              { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/555/pu/pl/master.m3u8' },
            ],
          },
        }],
      });

      const first = twitterHandler.responseInterceptor!.parseResponse(2, json);
      const second = twitterHandler.responseInterceptor!.parseResponse(2, json);
      expect(first).toHaveLength(1);
      expect(second).toHaveLength(0);
    });

    it('falls back to regex extraction on invalid JSON', () => {
      clearEmittedForTab(3);
      // Not valid JSON but contains m3u8 URL
      const text = '{"url":"https://video.twimg.com/ext_tw_video/888/pu/pl/master.m3u8"}';
      const results = twitterHandler.responseInterceptor!.parseResponse(3, text);
      expect(results).toHaveLength(1);
    });
  });
});
