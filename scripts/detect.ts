#!/usr/bin/env npx tsx
/**
 * FoxStream CLI — Detect video streams from a URL.
 *
 * Usage:
 *   npx tsx scripts/detect.ts <url>
 *   npx tsx scripts/detect.ts https://www.reddit.com/r/...
 *
 * Outputs JSON with detected video streams and their qualities.
 *
 * Limitations:
 * - Only detects videos whose m3u8/mp4 URLs are discoverable from the page HTML
 *   or from known API patterns (Reddit). Does NOT execute JavaScript.
 * - X/Twitter requires auth cookies — use the browser extension instead.
 */

import { Parser } from 'm3u8-parser';

interface QualityVariant {
  label: string;
  bandwidth?: number;
  url: string;
  codecs?: string;
}

interface DetectedStream {
  url: string;
  type: 'hls' | 'mp4' | 'webm' | 'unknown';
  qualities: QualityVariant[];
  durationSeconds?: number;
  structure: 'muxed' | 'demuxed' | 'unknown';
}

interface DetectionResult {
  pageUrl: string;
  streams: DetectedStream[];
  errors: string[];
}

function resolveUrl(base: string, relative: string): string {
  try {
    return new URL(relative, base).href;
  } catch {
    return relative;
  }
}

function inferType(url: string): DetectedStream['type'] {
  if (/\.m3u8(\?|$)/i.test(url)) return 'hls';
  if (/\.mp4(\?|$)/i.test(url)) return 'mp4';
  if (/\.webm(\?|$)/i.test(url)) return 'webm';
  return 'unknown';
}

async function parseHlsManifest(
  manifestUrl: string
): Promise<{ qualities: QualityVariant[]; duration?: number; structure: string }> {
  const res = await fetch(manifestUrl);
  if (!res.ok) return { qualities: [], structure: 'unknown' };

  const text = await res.text();
  const parser = new Parser();
  parser.push(text);
  parser.end();
  const manifest = parser.manifest;

  if (!manifest.playlists?.length) {
    const duration = manifest.segments?.reduce((sum: number, s: { duration: number }) => sum + s.duration, 0);
    return {
      qualities: [{ label: 'Default', url: manifestUrl }],
      duration: duration ? Math.round(duration) : undefined,
      structure: 'muxed',
    };
  }

  const qualities: QualityVariant[] = manifest.playlists
    .map((p: { attributes: { RESOLUTION?: { height: number }; BANDWIDTH?: number; CODECS?: string }; uri: string }) => ({
      label: p.attributes.RESOLUTION
        ? `${p.attributes.RESOLUTION.height}p`
        : `${Math.round((p.attributes.BANDWIDTH ?? 0) / 1000)}kbps`,
      bandwidth: p.attributes.BANDWIDTH,
      url: resolveUrl(manifestUrl, p.uri),
      codecs: p.attributes.CODECS,
    }))
    .sort((a: QualityVariant, b: QualityVariant) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0));

  const hasAudio = manifest.mediaGroups?.AUDIO
    && Object.keys(manifest.mediaGroups.AUDIO).length > 0;

  // Try to get duration from the lowest-bandwidth variant
  let duration: number | undefined;
  if (qualities.length > 0) {
    const cheapest = qualities[qualities.length - 1];
    try {
      const subRes = await fetch(cheapest.url);
      if (subRes.ok) {
        const subText = await subRes.text();
        const subParser = new Parser();
        subParser.push(subText);
        subParser.end();
        const d = subParser.manifest.segments?.reduce(
          (sum: number, s: { duration: number }) => sum + s.duration, 0
        );
        if (d) duration = Math.round(d);
      }
    } catch { /* ignore */ }
  }

  return {
    qualities,
    duration,
    structure: hasAudio ? 'demuxed' : 'muxed',
  };
}

/** Extract m3u8/mp4 URLs from HTML source */
function extractUrlsFromHtml(html: string, baseUrl: string): string[] {
  const urls = new Set<string>();

  // m3u8 and mp4 URLs in the HTML (in attributes, JSON, scripts)
  const mediaRegex = /https?:\/\/[^"'\s<>]+\.(?:m3u8|mp4|webm)(?:\?[^"'\s<>]*)*/gi;
  for (const match of html.matchAll(mediaRegex)) {
    urls.add(match[0]);
  }

  // Reddit-specific: v.redd.it URLs with HLSPlaylist
  const redditRegex = /https?:\/\/v\.redd\.it\/[a-z0-9]+\/HLSPlaylist\.m3u8[^"'\s]*/gi;
  for (const match of html.matchAll(redditRegex)) {
    urls.add(match[0]);
  }

  // og:video meta tag
  const ogVideoMatch = html.match(/<meta[^>]*property=["']og:video["'][^>]*content=["']([^"']+)["']/i)
    ?? html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:video["']/i);
  if (ogVideoMatch) urls.add(resolveUrl(baseUrl, ogVideoMatch[1]));

  // video source tags
  for (const match of html.matchAll(/<source[^>]*src=["']([^"']+)["']/gi)) {
    urls.add(resolveUrl(baseUrl, match[1]));
  }

  return [...urls];
}

/** For Reddit, try to construct the HLS playlist URL from the post URL */
async function tryRedditApi(pageUrl: string): Promise<string[]> {
  const urls: string[] = [];
  try {
    // Reddit's .json API returns post data including video URLs
    const jsonUrl = pageUrl.replace(/\/?$/, '.json');
    const res = await fetch(jsonUrl, {
      headers: { 'User-Agent': 'FoxStream/0.1' },
    });
    if (!res.ok) return urls;
    const data = await res.json();
    const text = JSON.stringify(data);

    // Extract HLS playlist URLs
    for (const match of text.matchAll(/https?:\/\/v\.redd\.it\/[^"]+HLSPlaylist\.m3u8[^"]*/gi)) {
      urls.push(match[0].replace(/\\u0026/g, '&').replace(/\\/g, ''));
    }
  } catch { /* ignore */ }
  return urls;
}

async function detect(pageUrl: string): Promise<DetectionResult> {
  const result: DetectionResult = { pageUrl, streams: [], errors: [] };
  const seenUrls = new Set<string>();

  // Step 0: If the input URL is itself a media URL, detect it directly
  if (/\.(m3u8|mp4|webm|mov)(\?|$)/i.test(pageUrl)) {
    seenUrls.add(pageUrl);
  }

  // Step 1: Try platform-specific APIs
  if (/reddit\.com/i.test(pageUrl)) {
    const redditUrls = await tryRedditApi(pageUrl);
    for (const url of redditUrls) seenUrls.add(url);
  }

  // Step 2: Fetch page HTML and extract URLs
  try {
    const res = await fetch(pageUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; FoxStream/0.1)' },
    });
    if (res.ok) {
      const html = await res.text();
      for (const url of extractUrlsFromHtml(html, pageUrl)) {
        seenUrls.add(url);
      }
    } else {
      result.errors.push(`Failed to fetch page: HTTP ${res.status}`);
    }
  } catch (e) {
    result.errors.push(`Failed to fetch page: ${e}`);
  }

  // Step 3: Filter and deduplicate
  const filtered = [...seenUrls].filter((url) => {
    // Skip HLS segments
    if (/\.ts(\?|$)/i.test(url)) return false;
    if (/\.vtt(\?|$)/i.test(url)) return false;
    // Skip Reddit variant playlists
    if (/v\.redd\.it\/[^/]+\/HLS_\d+/i.test(url)) return false;
    if (/v\.redd\.it\/[^/]+\/DASH_/i.test(url)) return false;
    return true;
  });

  // Deduplicate by directory fingerprint
  const fingerprints = new Map<string, string>();
  const deduped: string[] = [];
  for (const url of filtered) {
    try {
      const parsed = new URL(url);
      const dir = parsed.pathname.substring(0, parsed.pathname.lastIndexOf('/'));
      const fp = `${parsed.host}${dir}`;
      if (fp.length > 5 && fingerprints.has(fp)) {
        const existing = fingerprints.get(fp)!;
        // Prefer HLS over direct files
        if (inferType(url) === 'hls' && inferType(existing) !== 'hls') {
          deduped.splice(deduped.indexOf(existing), 1);
          fingerprints.set(fp, url);
          deduped.push(url);
        }
        continue;
      }
      if (fp.length > 5) fingerprints.set(fp, url);
      deduped.push(url);
    } catch {
      deduped.push(url);
    }
  }

  // Step 4: Enrich each detected URL
  for (const url of deduped) {
    const type = inferType(url);
    const stream: DetectedStream = {
      url,
      type,
      qualities: [],
      structure: 'unknown',
    };

    if (type === 'hls') {
      try {
        const hlsResult = await parseHlsManifest(url);
        stream.qualities = hlsResult.qualities;
        stream.durationSeconds = hlsResult.duration;
        stream.structure = hlsResult.structure as DetectedStream['structure'];
      } catch (e) {
        result.errors.push(`Failed to parse manifest ${url}: ${e}`);
      }
    }

    result.streams.push(stream);
  }

  return result;
}

// --- Main ---
const url = process.argv[2];
if (!url) {
  console.error('Usage: npx tsx scripts/detect.ts <url>');
  process.exit(1);
}

detect(url).then((result) => {
  console.log(JSON.stringify(result, null, 2));
}).catch((e) => {
  console.error('Detection failed:', e);
  process.exit(1);
});
