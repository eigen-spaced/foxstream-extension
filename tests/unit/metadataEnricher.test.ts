import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parseHlsManifest } from '@/background/metadataEnricher';

function loadFixture(name: string): string {
  return readFileSync(resolve(__dirname, '../fixtures', name), 'utf-8');
}

describe('parseHlsManifest', () => {
  const baseUrl = 'https://cdn.example.com/video/master.m3u8';

  it('parses a master playlist with multiple qualities', () => {
    const text = loadFixture('master.m3u8');
    const result = parseHlsManifest(text, baseUrl);

    expect(result.qualities).toHaveLength(3);
    expect(result.qualities[0].label).toBe('1080p');
    expect(result.qualities[1].label).toBe('720p');
    expect(result.qualities[2].label).toBe('480p');
    expect(result.structure).toBe('muxed');
  });

  it('sorts qualities by bandwidth descending', () => {
    const text = loadFixture('master.m3u8');
    const result = parseHlsManifest(text, baseUrl);

    for (let i = 0; i < result.qualities.length - 1; i++) {
      expect(result.qualities[i].bandwidth!).toBeGreaterThanOrEqual(
        result.qualities[i + 1].bandwidth!
      );
    }
  });

  it('resolves relative URIs against the manifest URL', () => {
    const text = loadFixture('master.m3u8');
    const result = parseHlsManifest(text, baseUrl);

    expect(result.qualities[0].url).toBe(
      'https://cdn.example.com/video/1080p/playlist.m3u8'
    );
  });

  it('parses a media playlist and calculates duration', () => {
    const text = loadFixture('media.m3u8');
    const result = parseHlsManifest(text, baseUrl);

    expect(result.qualities).toHaveLength(1);
    expect(result.qualities[0].label).toBe('Default');
    expect(result.durationSeconds).toBe(36); // 10 + 10 + 10 + 5.5 = 35.5, rounded
  });

  it('detects demuxed streams with separate audio groups', () => {
    const text = loadFixture('demuxed-master.m3u8');
    const result = parseHlsManifest(text, baseUrl);

    expect(result.structure).toBe('demuxed');
    expect(result.qualities).toHaveLength(2);
  });

  it('includes codecs when available', () => {
    const text = loadFixture('master.m3u8');
    const result = parseHlsManifest(text, baseUrl);

    expect(result.qualities[0].codecs).toBe('avc1.640028,mp4a.40.2');
  });
});
