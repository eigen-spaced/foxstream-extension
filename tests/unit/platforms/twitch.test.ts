import { describe, it, expect } from 'vitest';
import { twitchHandler } from '@/background/platforms/twitch';

describe('twitchHandler', () => {
  describe('capturePatterns', () => {
    it('captures Twitch m3u8 URLs', () => {
      const url = 'https://usher.twitch.tv/api/channel/hls/streamer.m3u8?token=abc';
      expect(twitchHandler.capturePatterns.some((p) => p.test(url))).toBe(true);
    });
  });

  describe('extractFingerprint', () => {
    it('returns twitch:stream for Twitch URLs', () => {
      expect(twitchHandler.extractFingerprint('https://usher.twitch.tv/api/channel/hls/streamer.m3u8'))
        .toBe('twitch:stream');
    });
  });

  describe('inferStreamType', () => {
    it('infers hls for Twitch URLs', () => {
      expect(twitchHandler.inferStreamType!('https://usher.twitch.tv/api/something')).toBe('hls');
    });
  });

  describe('matchesTabUrl', () => {
    it('matches twitch.tv', () => {
      expect(twitchHandler.matchesTabUrl('https://www.twitch.tv/streamer')).toBe(true);
    });

    it('does not match other sites', () => {
      expect(twitchHandler.matchesTabUrl('https://youtube.com')).toBe(false);
    });
  });
});
