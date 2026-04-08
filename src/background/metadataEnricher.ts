import browser from 'webextension-polyfill';
import { Parser } from 'm3u8-parser';
import type { QualityVariant, StreamStructure, DetectedVideo, PageMetadata } from '@/types';
import { resolveUrl } from '@/utils/url';
import { updateVideo } from './streamRegistry';

export interface HlsEnrichResult {
  qualities: QualityVariant[];
  durationSeconds?: number;
  structure: StreamStructure;
}

export async function enrichHlsManifest(manifestUrl: string): Promise<HlsEnrichResult> {
  const res = await fetch(manifestUrl, { credentials: 'omit' });
  if (!res.ok) return { qualities: [], structure: 'unknown' };

  const text = await res.text();
  const result = parseHlsManifest(text, manifestUrl);

  // Master playlists don't contain duration info — fetch the lowest-bandwidth
  // media sub-playlist to get segment durations (cheapest to download).
  if (!result.durationSeconds && result.qualities.length > 0) {
    const cheapest = result.qualities[result.qualities.length - 1];
    const duration = await fetchMediaPlaylistDuration(cheapest.url);
    if (duration !== undefined) {
      result.durationSeconds = duration;
    }
  }

  return result;
}

export function parseHlsManifest(text: string, manifestUrl: string): HlsEnrichResult {
  const parser = new Parser();
  parser.push(text);
  parser.end();
  const manifest = parser.manifest;

  if (!manifest.playlists?.length) {
    const duration = manifest.segments?.reduce(
      (sum: number, s) => sum + s.duration,
      0
    );
    return {
      qualities: [{ label: 'Default', url: manifestUrl }],
      durationSeconds: duration ? Math.round(duration) : undefined,
      structure: hasAudioGroups(manifest.mediaGroups) ? 'demuxed' : 'muxed',
    };
  }

  const allQualities: QualityVariant[] = manifest.playlists
    .map((p) => ({
      label: p.attributes.RESOLUTION
        ? `${p.attributes.RESOLUTION.height}p`
        : `${Math.round((p.attributes.BANDWIDTH ?? 0) / 1000)}kbps`,
      bandwidth: p.attributes.BANDWIDTH,
      url: resolveUrl(manifestUrl, p.uri),
      codecs: p.attributes.CODECS,
    }))
    .sort((a, b) => (b.bandwidth ?? 0) - (a.bandwidth ?? 0));

  // Deduplicate by label — keep the highest bitrate variant for each resolution
  const seen = new Map<string, QualityVariant>();
  for (const q of allQualities) {
    if (!seen.has(q.label) || (q.bandwidth ?? 0) > (seen.get(q.label)!.bandwidth ?? 0)) {
      seen.set(q.label, q);
    }
  }
  const qualities = [...seen.values()];

  return {
    qualities,
    structure: hasAudioGroups(manifest.mediaGroups) ? 'demuxed' : 'muxed',
  };
}

async function fetchMediaPlaylistDuration(mediaPlaylistUrl: string): Promise<number | undefined> {
  try {
    const res = await fetch(mediaPlaylistUrl, { credentials: 'omit' });
    if (!res.ok) return undefined;
    const text = await res.text();
    const parser = new Parser();
    parser.push(text);
    parser.end();
    const duration = parser.manifest.segments?.reduce(
      (sum: number, s) => sum + s.duration,
      0
    );
    return duration ? Math.round(duration) : undefined;
  } catch {
    return undefined;
  }
}

function hasAudioGroups(
  mediaGroups?: Record<string, Record<string, Record<string, unknown>>>
): boolean {
  if (!mediaGroups?.AUDIO) return false;
  return Object.keys(mediaGroups.AUDIO).length > 0;
}

async function queryContentScript(tabId: number): Promise<PageMetadata | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await browser.tabs.sendMessage(tabId, {
        type: 'GET_PAGE_METADATA',
      });
      return response as PageMetadata;
    } catch {
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 800));
      }
    }
  }
  return null;
}

export async function enrichVideo(video: DetectedVideo): Promise<void> {
  try {
    const [hlsResult, pageMetadata] = await Promise.all([
      video.streamType === 'hls'
        ? enrichHlsManifest(video.manifestUrl)
        : Promise.resolve(null),
      queryContentScript(video.tabId),
    ]);

    const patch: Partial<DetectedVideo> = {
      metadataStatus: 'resolved',
      metadataResolvedAt: Date.now(),
    };

    if (hlsResult) {
      patch.qualities = hlsResult.qualities;
      patch.streamStructure = hlsResult.structure;
      if (hlsResult.durationSeconds !== undefined) {
        patch.durationSeconds = hlsResult.durationSeconds;
      }
      if (hlsResult.qualities.length > 0) {
        patch.defaultQuality = hlsResult.qualities[0].label;
      }
    }

    if (pageMetadata) {
      patch.title = pageMetadata.title || undefined;
      patch.thumbnailUrl = pageMetadata.thumbnailUrl;
      if (pageMetadata.durationSeconds !== undefined && !patch.durationSeconds) {
        patch.durationSeconds = pageMetadata.durationSeconds;
      }
    }

    updateVideo(video.tabId, video.manifestUrl, patch);
  } catch {
    updateVideo(video.tabId, video.manifestUrl, { metadataStatus: 'failed' });
  }
}
