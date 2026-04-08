import { describe, it, expect } from 'vitest';
import {
  shouldCapture,
  shouldIgnore,
  inferStreamType,
  inferStreamTypeFromContentType,
  isMediaContentType,
  extractVideoFingerprint,
} from '@/background/urlSniffer';

describe('shouldCapture', () => {
  it('captures .m3u8 URLs', () => {
    expect(shouldCapture('https://cdn.example.com/video/master.m3u8')).toBe(true);
    expect(shouldCapture('https://cdn.example.com/video/master.m3u8?token=abc')).toBe(true);
  });

  it('captures .mp4 URLs', () => {
    expect(shouldCapture('https://cdn.example.com/video.mp4')).toBe(true);
    expect(shouldCapture('https://cdn.example.com/video.mp4?quality=high')).toBe(true);
  });

  it('captures .webm URLs', () => {
    expect(shouldCapture('https://cdn.example.com/video.webm')).toBe(true);
  });

  it('captures .mov URLs', () => {
    expect(shouldCapture('https://cdn.example.com/video.mov')).toBe(true);
  });

  it('captures Twitter/X video CDN URLs (pattern matches)', () => {
    // Note: these are ignored by shouldIgnore since the response interceptor handles them,
    // but the pattern itself still matches
    expect(shouldCapture('https://video.twimg.com/amplify_video/123/pl/master.m3u8')).toBe(true);
  });

  it('captures Twitch HLS URLs', () => {
    expect(shouldCapture('https://usher.twitch.tv/api/channel/hls/streamer.m3u8')).toBe(true);
  });

  it('captures YouTube manifest URLs', () => {
    expect(shouldCapture('https://manifest.googlevideo.com/api/manifest')).toBe(true);
  });

  it('does not capture non-media URLs', () => {
    expect(shouldCapture('https://example.com/page.html')).toBe(false);
    expect(shouldCapture('https://api.example.com/data.json')).toBe(false);
    expect(shouldCapture('https://cdn.example.com/image.jpg')).toBe(false);
  });
});

describe('shouldIgnore', () => {
  it('ignores .ts segment files', () => {
    expect(shouldIgnore('https://cdn.example.com/segment-001.ts')).toBe(true);
    expect(shouldIgnore('https://cdn.example.com/segment.ts?token=abc')).toBe(true);
  });

  it('ignores .vtt subtitle files', () => {
    expect(shouldIgnore('https://cdn.example.com/subs.vtt')).toBe(true);
  });

  it('ignores segment sub-playlists', () => {
    expect(shouldIgnore('https://cdn.example.com/video.m3u8?segment=1')).toBe(true);
  });

  it('does not ignore regular media URLs', () => {
    expect(shouldIgnore('https://cdn.example.com/master.m3u8')).toBe(false);
    expect(shouldIgnore('https://cdn.example.com/video.mp4')).toBe(false);
  });

  it('ignores Reddit variant playlists (HLS_720, DASH_720)', () => {
    expect(shouldIgnore('https://v.redd.it/abc123/HLS_720.m3u8')).toBe(true);
    expect(shouldIgnore('https://v.redd.it/abc123/HLS_1080.m3u8')).toBe(true);
    expect(shouldIgnore('https://v.redd.it/abc123/DASH_720.mp4')).toBe(true);
  });

  it('does not ignore Reddit master playlist', () => {
    expect(shouldIgnore('https://v.redd.it/abc123/HLSPlaylist.m3u8')).toBe(false);
  });

  it('ignores all Twitter/X CDN URLs (handled by response interceptor)', () => {
    expect(shouldIgnore('https://video.twimg.com/ext_tw_video/123/pl/master.m3u8')).toBe(true);
    expect(shouldIgnore('https://video.twimg.com/amplify_video/123/pl/master.m3u8')).toBe(true);
    expect(shouldIgnore('https://video.twimg.com/ext_tw_video/123/pl/avc1/high/720x720/playlist.m3u8')).toBe(true);
  });
});

describe('inferStreamType', () => {
  it('detects HLS streams', () => {
    expect(inferStreamType('https://cdn.example.com/master.m3u8')).toBe('hls');
    expect(inferStreamType('https://video.twimg.com/amplify_video/123/pl.m3u8')).toBe('hls');
  });

  it('detects MP4', () => {
    expect(inferStreamType('https://cdn.example.com/video.mp4')).toBe('mp4');
  });

  it('detects WebM', () => {
    expect(inferStreamType('https://cdn.example.com/video.webm')).toBe('webm');
  });

  it('detects MOV', () => {
    expect(inferStreamType('https://cdn.example.com/video.mov')).toBe('mov');
  });

  it('returns unknown for unrecognized URLs', () => {
    expect(inferStreamType('https://manifest.googlevideo.com/api')).toBe('unknown');
  });
});

describe('extractVideoFingerprint', () => {
  it('extracts Reddit video ID', () => {
    expect(extractVideoFingerprint('https://v.redd.it/abc123xyz/HLSPlaylist.m3u8')).toBe('reddit:abc123xyz');
    expect(extractVideoFingerprint('https://v.redd.it/abc123xyz/DASH_720.mp4')).toBe('reddit:abc123xyz');
  });

  it('groups Reddit master and variant URLs to same fingerprint', () => {
    const master = extractVideoFingerprint('https://v.redd.it/abc123/HLSPlaylist.m3u8');
    const variant = extractVideoFingerprint('https://v.redd.it/abc123/HLS_720.m3u8');
    const mp4 = extractVideoFingerprint('https://v.redd.it/abc123/DASH_720.mp4');
    expect(master).toBe(variant);
    expect(master).toBe(mp4);
  });

  it('extracts Twitter video ID', () => {
    expect(extractVideoFingerprint('https://video.twimg.com/ext_tw_video/1234567890/pl/master.m3u8')).toBe('twitter:1234567890');
  });

  it('groups Twitter master and variant URLs to same fingerprint', () => {
    const master = extractVideoFingerprint('https://video.twimg.com/ext_tw_video/123/pl/master.m3u8');
    const variant = extractVideoFingerprint('https://video.twimg.com/ext_tw_video/123/pl/avc1/high/720x720/playlist.m3u8');
    expect(master).toBe(variant);
  });

  it('groups generic CDN URLs from the same directory', () => {
    const master = extractVideoFingerprint('https://cdn.example.com/videos/12345/master.m3u8');
    const variant = extractVideoFingerprint('https://cdn.example.com/videos/12345/720p.m3u8');
    const mp4 = extractVideoFingerprint('https://cdn.example.com/videos/12345/video.mp4');
    expect(master).toBe(variant);
    expect(master).toBe(mp4);
    expect(master).not.toBeNull();
  });

  it('does not group URLs from different directories', () => {
    const a = extractVideoFingerprint('https://cdn.example.com/videos/111/master.m3u8');
    const b = extractVideoFingerprint('https://cdn.example.com/videos/222/master.m3u8');
    expect(a).not.toBe(b);
  });

  it('returns null for URLs with very short paths', () => {
    expect(extractVideoFingerprint('https://cdn.example.com/video.mp4')).toBeNull();
  });
});

describe('isMediaContentType', () => {
  it('recognizes video content types', () => {
    expect(isMediaContentType('video/mp4')).toBe(true);
    expect(isMediaContentType('video/webm')).toBe(true);
    expect(isMediaContentType('video/quicktime')).toBe(true);
    expect(isMediaContentType('video/ogg')).toBe(true);
  });

  it('recognizes audio content types', () => {
    expect(isMediaContentType('audio/mpeg')).toBe(true);
    expect(isMediaContentType('audio/mp4')).toBe(true);
    expect(isMediaContentType('audio/ogg')).toBe(true);
    expect(isMediaContentType('audio/aac')).toBe(true);
  });

  it('recognizes HLS/DASH content types', () => {
    expect(isMediaContentType('application/vnd.apple.mpegurl')).toBe(true);
    expect(isMediaContentType('application/x-mpegurl')).toBe(true);
    expect(isMediaContentType('application/dash+xml')).toBe(true);
  });

  it('handles content types with parameters', () => {
    expect(isMediaContentType('video/mp4; codecs="avc1.42E01E"')).toBe(true);
    expect(isMediaContentType('audio/mpeg; charset=utf-8')).toBe(true);
  });

  it('rejects non-media content types', () => {
    expect(isMediaContentType('text/html')).toBe(false);
    expect(isMediaContentType('application/json')).toBe(false);
    expect(isMediaContentType('image/jpeg')).toBe(false);
  });
});

describe('inferStreamTypeFromContentType', () => {
  it('detects HLS from content type', () => {
    expect(inferStreamTypeFromContentType('application/vnd.apple.mpegurl')).toBe('hls');
    expect(inferStreamTypeFromContentType('application/x-mpegurl')).toBe('hls');
  });

  it('detects MP4 from content type', () => {
    expect(inferStreamTypeFromContentType('video/mp4')).toBe('mp4');
    expect(inferStreamTypeFromContentType('audio/mp4')).toBe('mp4');
  });

  it('detects WebM from content type', () => {
    expect(inferStreamTypeFromContentType('video/webm')).toBe('webm');
    expect(inferStreamTypeFromContentType('audio/webm')).toBe('webm');
  });

  it('detects MOV from content type', () => {
    expect(inferStreamTypeFromContentType('video/quicktime')).toBe('mov');
  });

  it('returns unknown for generic video/audio types', () => {
    expect(inferStreamTypeFromContentType('video/ogg')).toBe('unknown');
    expect(inferStreamTypeFromContentType('audio/mpeg')).toBe('unknown');
  });
});
