import browser from 'webextension-polyfill';
import { sendToBridge, onBridgeMessage } from './bridgeClient';
import type {
  DetectedVideo,
  DownloadInfo,
  DownloadStatus,
  OutputFormat,
} from '@/types';

const downloads = new Map<string, DownloadInfo>();

/**
 * Broadcast a single download update to the popup.
 */
function broadcastUpdate(info: DownloadInfo): void {
  browser.runtime.sendMessage({ type: 'DOWNLOAD_UPDATE', download: info }).catch(() => {
    // Popup may be closed — ignore
  });
}

/**
 * Handle an incoming message from the bridge process.
 */
function handleBridgeMessage(msg: Record<string, unknown>): void {
  const type = msg.type as string;
  const id = msg.id as string | undefined;

  if (!id) return;

  const existing = downloads.get(id);
  if (!existing) return;

  switch (type) {
    case 'progress': {
      existing.status = (msg.phase === 'muxing' ? 'muxing' : 'downloading') as DownloadStatus;
      existing.percent = (msg.percent as number) ?? existing.percent;
      existing.bytesDownloaded = (msg.bytesDownloaded as number) ?? existing.bytesDownloaded;
      existing.speed = (msg.speed as string) ?? existing.speed;
      existing.phase = (msg.phase as string) ?? existing.phase;
      broadcastUpdate(existing);
      break;
    }
    case 'complete': {
      existing.status = 'complete';
      existing.percent = 100;
      existing.filePath = msg.path as string;
      existing.fileSize = msg.size as number;
      broadcastUpdate(existing);
      break;
    }
    case 'error': {
      existing.status = 'error';
      existing.error = msg.message as string;
      broadcastUpdate(existing);
      break;
    }
  }
}

// Wire up the bridge message handler
onBridgeMessage(handleBridgeMessage);

/**
 * Start a download for a detected video.
 */
export function startDownload(video: DetectedVideo, selectedQuality: string, outputFormat: OutputFormat = 'mp4'): DownloadInfo {
  const downloadId = crypto.randomUUID();

  // Always send the master playlist URL — the bridge handles quality selection
  const url = video.manifestUrl;

  const info: DownloadInfo = {
    id: downloadId,
    videoId: video.id,
    status: 'starting',
    percent: 0,
    bytesDownloaded: 0,
  };

  downloads.set(downloadId, info);

  sendToBridge({
    action: 'download',
    id: downloadId,
    url,
    streamType: video.streamType,
    streamStructure: video.streamStructure,
    platform: video.platform,
    title: video.title ?? video.pageTitle,
    tabUrl: video.tabUrl,
    durationSeconds: video.durationSeconds,
    qualities: video.qualities,
    selectedQuality,
    outputFormat,
    contentLength: video.contentLength,
  });

  return info;
}

/**
 * Cancel an in-flight download.
 */
export function cancelDownload(downloadId: string): void {
  const info = downloads.get(downloadId);
  if (!info) return;
  if (info.status === 'complete' || info.status === 'error' || info.status === 'cancelled') return;

  info.status = 'cancelled';
  sendToBridge({ action: 'cancel', id: downloadId });
  broadcastUpdate(info);
}

/**
 * Get all tracked downloads.
 */
export function getDownloads(): DownloadInfo[] {
  return Array.from(downloads.values());
}

