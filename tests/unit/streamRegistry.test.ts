import { describe, it, expect, vi, beforeEach } from 'vitest';
import browser from 'webextension-polyfill';
import {
  registerStream,
  getStreamsForTab,
  clearTab,
  _clearAll,
} from '@/background/streamRegistry';

beforeEach(() => {
  _clearAll();
  vi.clearAllMocks();
});

describe('registerStream', () => {
  it('registers a new stream for a tab', async () => {
    await registerStream(1, 'https://cdn.example.com/video.m3u8');
    const streams = getStreamsForTab(1);
    expect(streams).toHaveLength(1);
    expect(streams[0].manifestUrl).toBe('https://cdn.example.com/video.m3u8');
    expect(streams[0].tabId).toBe(1);
    expect(streams[0].metadataStatus).toBe('pending');
  });

  it('deduplicates streams by URL', async () => {
    await registerStream(1, 'https://cdn.example.com/video.m3u8');
    await registerStream(1, 'https://cdn.example.com/video.m3u8');
    expect(getStreamsForTab(1)).toHaveLength(1);
  });

  it('allows different URLs on the same tab (different videos)', async () => {
    // Different directory paths = different fingerprints = separate entries
    await registerStream(1, 'https://cdn.example.com/videos/aaa/video1.m3u8');
    await registerStream(1, 'https://cdn.example.com/videos/bbb/video2.m3u8');
    expect(getStreamsForTab(1)).toHaveLength(2);
  });

  it('deduplicates by video fingerprint (same Reddit video, different URLs)', async () => {
    await registerStream(1, 'https://v.redd.it/abc123/HLSPlaylist.m3u8');
    await registerStream(1, 'https://v.redd.it/abc123/DASH_720.mp4');
    expect(getStreamsForTab(1)).toHaveLength(1);
    // Should keep the HLS master, not the MP4
    expect(getStreamsForTab(1)[0].manifestUrl).toContain('HLSPlaylist');
  });

  it('deduplicates generic CDN URLs (HLS master + variant + MP4)', async () => {
    await registerStream(1, 'https://cdn.example.com/vids/12345/master.m3u8');
    await registerStream(1, 'https://cdn.example.com/vids/12345/720p.m3u8');
    await registerStream(1, 'https://cdn.example.com/vids/12345/video.mp4');
    expect(getStreamsForTab(1)).toHaveLength(1);
    expect(getStreamsForTab(1)[0].manifestUrl).toContain('master.m3u8');
  });

  it('updates the badge text', async () => {
    await registerStream(1, 'https://cdn.example.com/video.m3u8');
    expect(browser.action.setBadgeText).toHaveBeenCalledWith({
      text: '1',
      tabId: 1,
    });
  });

  it('sends a notification to the popup', async () => {
    await registerStream(1, 'https://cdn.example.com/video.m3u8');
    expect(browser.runtime.sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'VIDEO_DETECTED' })
    );
  });
});

describe('getStreamsForTab', () => {
  it('returns empty array for unknown tab', () => {
    expect(getStreamsForTab(999)).toEqual([]);
  });
});

describe('clearTab', () => {
  it('removes all streams for a tab', async () => {
    await registerStream(1, 'https://cdn.example.com/video.m3u8');
    clearTab(1);
    expect(getStreamsForTab(1)).toEqual([]);
  });

  it('resets the badge', async () => {
    await registerStream(1, 'https://cdn.example.com/video.m3u8');
    vi.clearAllMocks();
    clearTab(1);
    expect(browser.action.setBadgeText).toHaveBeenCalledWith({
      text: '',
      tabId: 1,
    });
  });
});
