import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  extractTwitterVideos,
  extractM3u8UrlsFromJson,
  twitterHandler,
} from '@/background/platforms/twitter';

function isTwitterApi(url: string): boolean {
  return twitterHandler.responseInterceptor!.apiMatchPatterns.some((p) => p.test(url));
}

function loadFixture(name: string): string {
  return readFileSync(resolve(__dirname, '../fixtures', name), 'utf-8');
}

describe('isTwitterApi', () => {
  it('matches Twitter API TweetDetail endpoint', () => {
    expect(isTwitterApi('https://api.twitter.com/graphql/abc/TweetDetail')).toBe(true);
  });

  it('matches X.com API TweetDetail endpoint', () => {
    expect(isTwitterApi('https://api.x.com/graphql/abc/TweetDetail')).toBe(true);
  });

  it('matches X.com GraphQL endpoints', () => {
    expect(isTwitterApi('https://x.com/i/api/graphql/abc123/TweetResultByRestId')).toBe(true);
    expect(isTwitterApi('https://api.x.com/graphql/abc123/TweetResultByRestId')).toBe(true);
  });

  it('matches broad x.com/i/api pattern', () => {
    expect(isTwitterApi('https://x.com/i/api/2/timeline/home.json')).toBe(true);
    expect(isTwitterApi('https://twitter.com/i/api/2/video/config')).toBe(true);
  });

  it('does not match non-Twitter URLs', () => {
    expect(isTwitterApi('https://api.reddit.com/something')).toBe(false);
    expect(isTwitterApi('https://example.com')).toBe(false);
  });
});

describe('extractTwitterVideos', () => {
  it('extracts video info from a TweetDetail-shaped response', () => {
    const json = JSON.parse(loadFixture('twitter-api-response.json'));
    const videos = extractTwitterVideos(json);

    expect(videos).toHaveLength(1);
    expect(videos[0].videoId).toBe('567972074346807296');
    expect(videos[0].hlsUrl).toContain('.m3u8');
    expect(videos[0].durationMs).toBe(30000);
    expect(videos[0].thumbnailUrl).toContain('pbs.twimg.com');
    expect(videos[0].mp4Variants).toHaveLength(2);
    expect(videos[0].mp4Variants[0].bitrate).toBeGreaterThan(videos[0].mp4Variants[1].bitrate);
  });

  it('deduplicates videos by ID', () => {
    const json = {
      a: {
        type: 'video',
        media_url_https: 'https://pbs.twimg.com/thumb.jpg',
        video_info: {
          duration_millis: 5000,
          variants: [
            { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/123/pu/pl/master.m3u8' },
          ],
        },
      },
      b: {
        type: 'video',
        media_url_https: 'https://pbs.twimg.com/thumb2.jpg',
        video_info: {
          duration_millis: 5000,
          variants: [
            { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/123/pu/pl/master.m3u8?tag=2' },
          ],
        },
      },
    };
    const videos = extractTwitterVideos(json);
    expect(videos).toHaveLength(1);
  });

  it('skips animated_gif type (tweet_video GIFs are not real videos)', () => {
    const json = {
      media: [{
        type: 'animated_gif',
        media_url_https: 'https://pbs.twimg.com/thumb.jpg',
        video_info: {
          variants: [
            { bitrate: 0, content_type: 'video/mp4', url: 'https://video.twimg.com/tweet_video/abc.mp4' },
          ],
        },
      }],
    };
    const videos = extractTwitterVideos(json);
    expect(videos).toHaveLength(0);
  });

  it('returns empty for non-video responses', () => {
    const json = { data: { user: { name: 'test' } } };
    expect(extractTwitterVideos(json)).toEqual([]);
  });

  it('handles deeply nested video_info', () => {
    const json = {
      data: {
        timeline: {
          instructions: [{
            entries: [{
              content: {
                itemContent: {
                  tweet_results: {
                    result: {
                      legacy: {
                        extended_entities: {
                          media: [{
                            type: 'video',
                            media_url_https: 'https://pbs.twimg.com/thumb.jpg',
                            video_info: {
                              duration_millis: 10000,
                              variants: [
                                { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/999/pu/pl/master.m3u8' },
                              ],
                            },
                          }],
                        },
                      },
                    },
                  },
                },
              },
            }],
          }],
        },
      },
    };
    const videos = extractTwitterVideos(json);
    expect(videos).toHaveLength(1);
    expect(videos[0].videoId).toBe('999');
  });
});

describe('extractM3u8UrlsFromJson (regex fallback)', () => {
  it('extracts .m3u8 URLs from raw JSON text', () => {
    const fixture = loadFixture('twitter-api-response.json');
    const urls = extractM3u8UrlsFromJson(fixture);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('.m3u8');
  });

  it('deduplicates URLs', () => {
    const json = JSON.stringify({
      a: 'https://example.com/video.m3u8',
      b: 'https://example.com/video.m3u8',
    });
    expect(extractM3u8UrlsFromJson(json)).toHaveLength(1);
  });

  it('filters out segment URLs', () => {
    const json = JSON.stringify({
      master: 'https://example.com/master.m3u8',
      segment: 'https://example.com/seg-1/chunk.m3u8',
    });
    const urls = extractM3u8UrlsFromJson(json);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('master');
  });

  it('keeps shortest path (master) per Twitter video ID', () => {
    const json = JSON.stringify({
      master: 'https://video.twimg.com/ext_tw_video/123/pl/master.m3u8',
      variant: 'https://video.twimg.com/ext_tw_video/123/pl/avc1/high/720x720/playlist.m3u8',
    });
    const urls = extractM3u8UrlsFromJson(json);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('master');
  });

  it('returns empty array when no m3u8 URLs found', () => {
    expect(extractM3u8UrlsFromJson('{"video": "https://example.com/video.mp4"}')).toEqual([]);
  });
});
