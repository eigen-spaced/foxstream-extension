// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { extractTitle, extractThumbnail, extractDuration } from '@/content/metadataExtractor';

beforeEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
  document.title = '';
});

describe('extractTitle', () => {
  it('returns og:title when available', () => {
    document.head.innerHTML = '<meta property="og:title" content="Test Video Title">';
    expect(extractTitle()).toBe('Test Video Title');
  });

  it('falls back to twitter:title', () => {
    document.head.innerHTML = '<meta name="twitter:title" content="Tweet Video">';
    expect(extractTitle()).toBe('Tweet Video');
  });

  it('falls back to document.title', () => {
    document.title = 'Page Title';
    expect(extractTitle()).toBe('Page Title');
  });

  it('prefers og:title over document.title', () => {
    document.head.innerHTML = '<meta property="og:title" content="OG Title">';
    document.title = 'Page Title';
    expect(extractTitle()).toBe('OG Title');
  });
});

describe('extractThumbnail', () => {
  it('returns og:image when available', () => {
    document.head.innerHTML = '<meta property="og:image" content="https://example.com/thumb.jpg">';
    expect(extractThumbnail()).toBe('https://example.com/thumb.jpg');
  });

  it('falls back to twitter:image', () => {
    document.head.innerHTML = '<meta name="twitter:image" content="https://example.com/tw-thumb.jpg">';
    expect(extractThumbnail()).toBe('https://example.com/tw-thumb.jpg');
  });

  it('returns undefined when no thumbnail meta tags', () => {
    expect(extractThumbnail()).toBeUndefined();
  });
});

describe('extractDuration', () => {
  it('returns duration from video:duration meta tag', () => {
    document.head.innerHTML = '<meta property="video:duration" content="120">';
    expect(extractDuration()).toBe(120);
  });

  it('returns undefined when no duration info available', () => {
    expect(extractDuration()).toBeUndefined();
  });
});
