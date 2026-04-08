import { useState, useEffect, useCallback } from 'react';
import browser from 'webextension-polyfill';
import type { DownloadInfo, OutputFormat } from '@/types';

/**
 * Tracks download state for all videos.
 * Fetches initial state on mount.
 * Download updates are fed in via handleDownloadUpdate() — called from
 * the popup's single onMessage listener to avoid multiple competing listeners.
 */
export function useDownloads(): {
  downloads: Map<string, DownloadInfo>;
  handleDownloadUpdate: (download: DownloadInfo) => void;
  startDownload: (videoId: string, video: unknown, selectedQuality: string, outputFormat: OutputFormat) => void;
  cancelDownload: (downloadId: string) => void;
} {
  const [downloads, setDownloads] = useState<Map<string, DownloadInfo>>(new Map());

  // Fetch existing downloads on mount
  useEffect(() => {
    browser.runtime
      .sendMessage({ type: 'GET_DOWNLOADS' })
      .then((response: unknown) => {
        const r = response as { type?: string; downloads?: DownloadInfo[] } | undefined;
        if (r?.type === 'DOWNLOADS_STATE' && r.downloads) {
          const map = new Map<string, DownloadInfo>();
          for (const d of r.downloads) {
            map.set(d.videoId, d);
          }
          setDownloads(map);
        }
      })
      .catch(() => {});
  }, []);

  const handleDownloadUpdate = useCallback((download: DownloadInfo) => {
    setDownloads((prev) => {
      const next = new Map(prev);
      next.set(download.videoId, download);
      return next;
    });
  }, []);

  const start = useCallback((videoId: string, video: unknown, selectedQuality: string, outputFormat: OutputFormat) => {
    browser.runtime
      .sendMessage({ type: 'DOWNLOAD_VIDEO', video, selectedQuality, outputFormat })
      .then((response: unknown) => {
        const r = response as { type?: string; download?: DownloadInfo } | undefined;
        if (r?.type === 'DOWNLOAD_UPDATE' && r.download) {
          handleDownloadUpdate(r.download);
        }
      })
      .catch(console.error);
  }, [handleDownloadUpdate]);

  const cancel = useCallback((downloadId: string) => {
    browser.runtime
      .sendMessage({ type: 'CANCEL_DOWNLOAD', downloadId })
      .catch(console.error);
  }, []);

  return { downloads, handleDownloadUpdate, startDownload: start, cancelDownload: cancel };
}
