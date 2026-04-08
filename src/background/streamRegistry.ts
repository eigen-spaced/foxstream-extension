import browser from 'webextension-polyfill';
import type { DetectedVideo, Platform, StreamType } from '@/types';
import { inferStreamType, extractVideoFingerprint, type HttpMediaInfo } from './urlSniffer';

const registry = new Map<number, Map<string, DetectedVideo>>();
const fingerprintIndex = new Map<number, Map<string, string>>();

export function notifyPopup(message: unknown): void {
  browser.runtime.sendMessage(message).catch(() => {});
}

export function updateBadge(tabId: number, count: number): void {
  browser.action.setBadgeText({ text: count > 0 ? String(count) : '', tabId });
  browser.action.setBadgeBackgroundColor({ color: '#0F766E', tabId });
}

export function detectPlatform(url: string): Platform {
  if (/twitter\.com|x\.com/i.test(url)) return 'twitter';
  if (/reddit\.com/i.test(url)) return 'reddit';
  if (/twitch\.tv/i.test(url)) return 'twitch';
  if (/youtube\.com|youtu\.be/i.test(url)) return 'youtube';
  return 'generic';
}

// --- Fingerprint dedup helpers ---

function getTabFingerprints(tabId: number): Map<string, string> {
  let fp = fingerprintIndex.get(tabId);
  if (!fp) {
    fp = new Map();
    fingerprintIndex.set(tabId, fp);
  }
  return fp;
}

function getTabRegistry(tabId: number): Map<string, DetectedVideo> {
  let reg = registry.get(tabId);
  if (!reg) {
    reg = new Map();
    registry.set(tabId, reg);
  }
  return reg;
}

/**
 * Checks fingerprint dedup. Returns:
 * - 'skip' if the URL should be silently dropped (duplicate)
 * - 'replace' if the existing entry should be replaced (new HLS beats old non-HLS)
 * - 'new' if this is a genuinely new video
 */
function checkFingerprint(
  tabId: number,
  url: string,
  streamType: StreamType
): 'skip' | 'replace' | 'new' {
  const fingerprint = extractVideoFingerprint(url);
  if (!fingerprint) return 'new';

  const tabFp = getTabFingerprints(tabId);
  const tabReg = getTabRegistry(tabId);
  const existingUrl = tabFp.get(fingerprint);

  if (existingUrl && tabReg.has(existingUrl)) {
    const existing = tabReg.get(existingUrl)!;
    // HLS already registered — always keep it (it has quality variants)
    if (existing.streamType === 'hls') return 'skip';
    // New is HLS, existing isn't — replace with the richer format
    if (streamType === 'hls') return 'replace';
    // Both non-HLS — keep first
    return 'skip';
  }

  tabFp.set(fingerprint, url);
  return 'new';
}

// --- Registration ---

export async function registerStream(tabId: number, url: string): Promise<void> {
  const tabReg = getTabRegistry(tabId);
  if (tabReg.has(url)) return;

  const streamType = inferStreamType(url);
  const result = checkFingerprint(tabId, url, streamType);
  if (result === 'skip') return;

  if (result === 'replace') {
    const fp = extractVideoFingerprint(url)!;
    const oldUrl = getTabFingerprints(tabId).get(fp)!;
    const oldVideo = tabReg.get(oldUrl);
    tabReg.delete(oldUrl);
    if (oldVideo) {
      notifyPopup({ type: 'VIDEO_UPDATED', id: oldVideo.id, patch: { manifestUrl: url } });
    }
    getTabFingerprints(tabId).set(fp, url);
  }

  const video = await createVideo(tabId, url, streamType);
  tabReg.set(url, video);
  notifyPopup({ type: 'VIDEO_DETECTED', video });
  updateBadge(tabId, tabReg.size);
  persistRegistry();
}

export async function registerHttpMedia(tabId: number, info: HttpMediaInfo): Promise<void> {
  const tabReg = getTabRegistry(tabId);
  if (tabReg.has(info.url)) return;

  const result = checkFingerprint(tabId, info.url, info.streamType);
  if (result !== 'new') return; // HTTP media never replaces existing entries

  const video = await createVideo(tabId, info.url, info.streamType, {
    contentType: info.contentType,
    contentLength: info.contentLength,
  });
  tabReg.set(info.url, video);
  notifyPopup({ type: 'VIDEO_DETECTED', video });
  updateBadge(tabId, tabReg.size);
  persistRegistry();
}

async function createVideo(
  tabId: number,
  url: string,
  streamType: StreamType,
  extra?: Partial<DetectedVideo>
): Promise<DetectedVideo> {
  const tab = await browser.tabs.get(tabId).catch(() => null);
  return {
    id: crypto.randomUUID(),
    tabId,
    tabUrl: tab?.url ?? '',
    platform: detectPlatform(tab?.url ?? ''),
    detectionMethod: 'url-sniff',
    streamType,
    streamStructure: 'unknown',
    manifestUrl: url,
    qualities: [],
    detectedAt: Date.now(),
    metadataStatus: 'pending',
    ...extra,
  };
}

// --- State access ---

export function updateVideo(tabId: number, url: string, patch: Partial<DetectedVideo>): void {
  const video = registry.get(tabId)?.get(url);
  if (!video) return;
  Object.assign(video, patch);
  notifyPopup({ type: 'VIDEO_UPDATED', id: video.id, patch });
  persistRegistry();
}

export function getStreamsForTab(tabId: number): DetectedVideo[] {
  return [...(registry.get(tabId)?.values() ?? [])];
}

export function clearTab(tabId: number): void {
  registry.delete(tabId);
  fingerprintIndex.delete(tabId);
  updateBadge(tabId, 0);
  persistRegistry();
}

// --- Persistence ---

function persistRegistry(): void {
  const serialized: Record<string, DetectedVideo[]> = {};
  for (const [tabId, map] of registry) {
    serialized[String(tabId)] = [...map.values()];
  }
  browser.storage.local.set({ registry: serialized }).catch(() => {});
}

export async function loadRegistry(): Promise<void> {
  const data = await browser.storage.local.get('registry').catch(() => ({}));
  const stored = (data as Record<string, Record<string, DetectedVideo[]>>).registry;
  if (!stored) return;
  for (const [tabIdStr, videos] of Object.entries(stored)) {
    const tabId = Number(tabIdStr);
    const map = new Map<string, DetectedVideo>();
    for (const video of videos as DetectedVideo[]) {
      map.set(video.manifestUrl, video);
    }
    registry.set(tabId, map);
    updateBadge(tabId, map.size);
  }
}

// --- Testing helpers ---

export function _getRegistry(): Map<number, Map<string, DetectedVideo>> {
  return registry;
}

export function _clearAll(): void {
  registry.clear();
  fingerprintIndex.clear();
}
