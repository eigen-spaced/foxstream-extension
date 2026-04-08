import browser from 'webextension-polyfill';
import { initUrlSniffer } from './urlSniffer';
import {
  initResponseInterceptor,
  clearEmittedForTab,
  type TwitterDetectionResult,
} from './responseInterceptor';
import {
  registerStream,
  registerHttpMedia,
  clearTab,
  getStreamsForTab,
  loadRegistry,
  updateVideo,
} from './streamRegistry';
import { enrichVideo } from './metadataEnricher';
import { checkBridgeInstalled } from './bridgeClient';
import { startDownload, cancelDownload, getDownloads } from './downloadManager';

// --- Helpers ---

function enrichIfPending(tabId: number, url: string): void {
  const video = getStreamsForTab(tabId).find((v) => v.manifestUrl === url);
  if (video?.metadataStatus === 'pending') {
    enrichVideo(video).catch(console.error);
  }
}

function clearTabState(tabId: number): void {
  clearTab(tabId);
  clearEmittedForTab(tabId);
  tabUrls.delete(tabId);
}

// --- Detection handlers ---

async function handleDetection(tabId: number, url: string): Promise<void> {
  await registerStream(tabId, url);
  enrichIfPending(tabId, url);
}

async function handleTwitterDetection(
  tabId: number,
  result: TwitterDetectionResult
): Promise<void> {
  await registerStream(tabId, result.url);

  const patch: Partial<Record<string, unknown>> = {
    detectionMethod: 'response-body',
  };
  if (result.thumbnailUrl) patch.thumbnailUrl = result.thumbnailUrl;
  if (result.durationMs) patch.durationSeconds = Math.round(result.durationMs / 1000);
  updateVideo(tabId, result.url, patch);

  enrichIfPending(tabId, result.url);
}

// --- Initialize ---

loadRegistry().catch(console.error);

// Layer A: URL sniffer + HTTP media content-type detection
initUrlSniffer(
  (tabId, url) => {
    handleDetection(tabId, url).catch(console.error);
  },
  async (tabId, info) => {
    await registerHttpMedia(tabId, info);
    enrichIfPending(tabId, info.url);
  }
);

// Layer B: Response body interceptor (X/Twitter)
initResponseInterceptor((tabId, result) => {
  handleTwitterDetection(tabId, result).catch(console.error);
});

// --- Tab lifecycle ---

browser.tabs.onRemoved.addListener((tabId) => clearTabState(tabId));

// Real page navigations
browser.webNavigation.onCommitted.addListener((details) => {
  if (details.frameId !== 0) return;
  if (details.transitionType === 'auto_subframe' || details.transitionType === 'manual_subframe') return;
  clearTabState(details.tabId);
});

// SPA navigations (pushState) — X/Twitter, Reddit new UI, etc.
const tabUrls = new Map<number, string>();

browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!changeInfo.url) return;
  const prev = tabUrls.get(tabId);
  tabUrls.set(tabId, changeInfo.url);
  if (!prev) return;

  try {
    const prevUrl = new URL(prev);
    const currUrl = new URL(changeInfo.url);
    if (prevUrl.origin === currUrl.origin && prevUrl.pathname === currUrl.pathname) return;
  } catch { /* clear on parse failure */ }

  clearTabState(tabId);
});

// --- Popup messages ---

browser.runtime.onMessage.addListener(
  (msg: unknown, _sender, sendResponse): true => {
    if (msg && typeof msg === 'object' && 'type' in msg) {
      const m = msg as Record<string, unknown>;
      if (m.type === 'GET_VIDEOS' && 'tabId' in m) {
        sendResponse(getStreamsForTab(m.tabId as number));
      }
      if (m.type === 'CLEAR_TAB' && 'tabId' in m) {
        clearTabState(m.tabId as number);
        sendResponse({ ok: true });
      }
      if (m.type === 'CHECK_BRIDGE') {
        checkBridgeInstalled().then((status) => {
          sendResponse({ type: 'BRIDGE_STATUS', status });
        });
      }
      if (m.type === 'DOWNLOAD_VIDEO' && 'video' in m && 'selectedQuality' in m) {
        const info = startDownload(
          m.video as import('@/types').DetectedVideo,
          m.selectedQuality as string,
          (m.outputFormat as import('@/types').OutputFormat) ?? 'mp4'
        );
        sendResponse({ type: 'DOWNLOAD_UPDATE', download: info });
      }
      if (m.type === 'CANCEL_DOWNLOAD' && 'downloadId' in m) {
        cancelDownload(m.downloadId as string);
        sendResponse({ ok: true });
      }
      if (m.type === 'GET_DOWNLOADS') {
        sendResponse({ type: 'DOWNLOADS_STATE', downloads: getDownloads() });
      }
    }
    return true;
  }
);
