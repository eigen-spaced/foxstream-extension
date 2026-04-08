import { describe, it, expect } from 'vitest';
import { genericHandler } from '@/background/platforms/generic';

describe('genericHandler', () => {
  describe('capturePatterns', () => {
    it('captures .m3u8 URLs', () => {
      expect(genericHandler.capturePatterns.some((p) => p.test('https://cdn.example.com/video/master.m3u8'))).toBe(true);
    });

    it('captures .mp4 URLs', () => {
      expect(genericHandler.capturePatterns.some((p) => p.test('https://cdn.example.com/video.mp4'))).toBe(true);
    });

    it('captures .webm URLs', () => {
      expect(genericHandler.capturePatterns.some((p) => p.test('https://cdn.example.com/video.webm'))).toBe(true);
    });

    it('captures .mov URLs', () => {
      expect(genericHandler.capturePatterns.some((p) => p.test('https://cdn.example.com/video.mov'))).toBe(true);
    });

    it('captures googlevideo manifest URLs', () => {
      expect(genericHandler.capturePatterns.some((p) => p.test('https://manifest.googlevideo.com/something'))).toBe(true);
    });

    it('captures .m3u8 with query string', () => {
      expect(genericHandler.capturePatterns.some((p) => p.test('https://cdn.example.com/master.m3u8?token=abc'))).toBe(true);
    });
  });

  describe('ignorePatterns', () => {
    it('ignores .ts segment files', () => {
      expect(genericHandler.ignorePatterns.some((p) => p.test('https://cdn.example.com/seg-1.ts'))).toBe(true);
    });

    it('ignores .vtt subtitle files', () => {
      expect(genericHandler.ignorePatterns.some((p) => p.test('https://cdn.example.com/sub.vtt'))).toBe(true);
    });

    it('ignores chunklist URLs', () => {
      expect(genericHandler.ignorePatterns.some((p) => p.test('https://cdn.example.com/chunklist_1.m3u8'))).toBe(true);
    });

    it('ignores index_N variant playlists', () => {
      expect(genericHandler.ignorePatterns.some((p) => p.test('https://cdn.example.com/index_3_720.m3u8'))).toBe(true);
    });
  });

  describe('extractFingerprint', () => {
    it('extracts generic fingerprint from CDN URL', () => {
      expect(genericHandler.extractFingerprint('https://cdn.example.com/videos/12345/master.m3u8'))
        .toBe('generic:cdn.example.com/videos/12345');
    });

    it('returns null for URLs with shallow paths', () => {
      expect(genericHandler.extractFingerprint('https://cdn.example.com/v.mp4')).toBeNull();
    });

    it('returns null for root-level URLs', () => {
      expect(genericHandler.extractFingerprint('https://cdn.example.com/')).toBeNull();
    });
  });

  describe('inferStreamType', () => {
    it('infers hls from .m3u8', () => {
      expect(genericHandler.inferStreamType!('https://example.com/master.m3u8')).toBe('hls');
    });

    it('infers mp4 from .mp4', () => {
      expect(genericHandler.inferStreamType!('https://example.com/video.mp4')).toBe('mp4');
    });

    it('infers webm from .webm', () => {
      expect(genericHandler.inferStreamType!('https://example.com/video.webm')).toBe('webm');
    });

    it('infers mov from .mov', () => {
      expect(genericHandler.inferStreamType!('https://example.com/video.mov')).toBe('mov');
    });

    it('returns null for unknown extensions', () => {
      expect(genericHandler.inferStreamType!('https://example.com/something')).toBeNull();
    });
  });

});
