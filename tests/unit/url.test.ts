import { describe, it, expect } from 'vitest';
import { resolveUrl } from '@/utils/url';

describe('resolveUrl', () => {
  it('resolves a relative URL against a base', () => {
    expect(resolveUrl('https://cdn.example.com/video/master.m3u8', '720p/playlist.m3u8')).toBe(
      'https://cdn.example.com/video/720p/playlist.m3u8'
    );
  });

  it('returns absolute URLs as-is', () => {
    expect(
      resolveUrl('https://cdn.example.com/video/master.m3u8', 'https://other.com/video.m3u8')
    ).toBe('https://other.com/video.m3u8');
  });

  it('handles URLs with query parameters', () => {
    expect(
      resolveUrl('https://cdn.example.com/video/master.m3u8?token=abc', 'playlist.m3u8')
    ).toBe('https://cdn.example.com/video/playlist.m3u8');
  });

  it('returns the relative string on invalid input', () => {
    expect(resolveUrl('not-a-url', 'also-not-a-url')).toBe('also-not-a-url');
  });
});
