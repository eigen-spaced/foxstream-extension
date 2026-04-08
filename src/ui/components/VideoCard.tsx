import browser from 'webextension-polyfill';
import type { DetectedVideo, BridgeStatus, DownloadInfo, OutputFormat } from '@/types';
import { QualityBadge } from './QualityBadge';
import { VideoCardSkeleton } from './VideoCardSkeleton';
import { useState } from 'react';

const OUTPUT_FORMATS: OutputFormat[] = ['mp4', 'webm', 'mov'];

function formatDuration(seconds?: number): string {
  if (seconds === undefined) return '--:--';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatFileSize(bytes?: number): string | null {
  if (!bytes) return null;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const PLATFORM_LABELS: Record<string, string> = {
  twitter: 'X',
  reddit: 'Reddit',
  twitch: 'Twitch',
  youtube: 'YouTube',
  generic: 'Web',
};

function formatDownloadSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

interface VideoCardProps {
  video: DetectedVideo;
  bridgeStatus: BridgeStatus;
  download?: DownloadInfo;
  onDownload: (selectedQuality: string, outputFormat: OutputFormat) => void;
  onCancel: (downloadId: string) => void;
}

export function VideoCard({ video, bridgeStatus, download, onDownload, onCancel }: VideoCardProps) {
  const [copied, setCopied] = useState(false);
  const [showBridgeHint, setShowBridgeHint] = useState(false);
  const [selectedQuality, setSelectedQuality] = useState(
    video.defaultQuality ?? video.qualities[0]?.label ?? ''
  );
  const [selectedFormat, setSelectedFormat] = useState<OutputFormat>('mp4');

  if (video.metadataStatus === 'pending') {
    return <VideoCardSkeleton />;
  }

  const title = video.title || video.pageTitle || video.tabUrl;
  const fileSize = formatFileSize(video.contentLength);
  const isActive = download != null &&
    (download.status === 'starting' || download.status === 'downloading' || download.status === 'muxing');

  function handleCopy() {
    const qualityUrl =
      video.qualities.find((q) => q.label === selectedQuality)?.url ??
      video.manifestUrl;
    navigator.clipboard.writeText(qualityUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  function handleDownload() {
    onDownload(selectedQuality, selectedFormat);
  }

  function handleGetBridge() {
    browser.tabs.create({
      url: 'https://github.com/user/foxstream-bridge/releases',
    });
  }

  return (
    <div className="flex gap-2 px-3 py-2">
      {/* Thumbnail */}
      <div className="flex-shrink-0 w-20 h-14 rounded overflow-hidden bg-gray-200 dark:bg-gray-700 relative">
        {video.thumbnailUrl ? (
          <img
            src={video.thumbnailUrl}
            alt=""
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-gray-400 text-[10px]">
            No thumb
          </div>
        )}
        {video.durationSeconds !== undefined && (
          <span className="absolute bottom-0.5 right-0.5 bg-black/75 text-white text-[9px] px-1 rounded">
            {formatDuration(video.durationSeconds)}
          </span>
        )}
      </div>

      {/* Info */}
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        {/* Title + badges */}
        <div className="flex items-start gap-1.5">
          <div className="flex items-center gap-1 flex-shrink-0">
            <QualityBadge streamType={video.streamType} />
            {video.streamStructure === 'demuxed' && (
              <span
                className="px-1 py-0 text-[9px] font-medium rounded bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200"
                title="Separate audio and video tracks"
              >
                A+V
              </span>
            )}
          </div>
          <p className="text-xs font-medium leading-tight line-clamp-1 min-w-0" title={title}>
            {title}
          </p>
        </div>

        {/* Meta line */}
        <div className="flex items-center gap-1.5 text-[10px] text-gray-500 dark:text-gray-400">
          {video.durationSeconds === undefined && <span>--:--</span>}
          {fileSize && (
            <>
              <span>{fileSize}</span>
              <span>·</span>
            </>
          )}
          <span>{PLATFORM_LABELS[video.platform] ?? video.platform}</span>
          {video.contentType && video.streamType !== 'hls' && (
            <>
              <span>·</span>
              <span className="text-gray-400 dark:text-gray-500">{video.contentType}</span>
            </>
          )}
        </div>

        {/* Actions row */}
        <div className="flex items-center gap-1.5">
          {video.qualities.length > 1 && !isActive && (
            <select
              value={selectedQuality}
              onChange={(e) => setSelectedQuality(e.target.value)}
              className="text-[10px] px-1 py-0 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 h-5"
            >
              {video.qualities.map((q) => (
                <option key={q.label} value={q.label}>
                  {q.label}
                </option>
              ))}
            </select>
          )}

          {!isActive && bridgeStatus === 'connected' && (
            <select
              value={selectedFormat}
              onChange={(e) => setSelectedFormat(e.target.value as OutputFormat)}
              className="text-[10px] px-1 py-0 rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 h-5"
            >
              {OUTPUT_FORMATS.map((f) => (
                <option key={f} value={f}>
                  .{f}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={handleCopy}
            className="text-[10px] px-1.5 py-0 rounded bg-teal-600 text-white hover:bg-teal-700 transition-colors h-5"
          >
            {copied ? 'Copied!' : 'Copy URL'}
          </button>

          {/* Download button — state depends on bridge status + download state */}
          {!download && bridgeStatus === 'unchecked' && (
            <button
              disabled
              className="text-[10px] px-1.5 py-0 rounded bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 h-5 cursor-wait"
            >
              ...
            </button>
          )}
          {!download && bridgeStatus === 'connected' && (
            <button
              onClick={handleDownload}
              className="text-[10px] px-1.5 py-0 rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors h-5"
            >
              Download
            </button>
          )}
          {!download && bridgeStatus === 'not_installed' && (
            <button
              onClick={() => setShowBridgeHint((v) => !v)}
              className="text-[10px] px-1.5 py-0 rounded bg-gray-300 dark:bg-gray-600 text-gray-500 dark:text-gray-400 hover:text-blue-500 dark:hover:text-blue-400 transition-colors h-5"
              title="FoxStream Bridge not installed"
            >
              Download
            </button>
          )}

          {/* Active download: cancel button */}
          {isActive && download && (
            <button
              onClick={() => onCancel(download.id)}
              className="text-[10px] px-1.5 py-0 rounded bg-red-600 text-white hover:bg-red-700 transition-colors h-5"
            >
              Cancel
            </button>
          )}
        </div>

        {/* Download progress bar */}
        {download && isActive && (
          <div className="flex flex-col gap-0.5">
            <div className="w-full h-1.5 bg-gray-200 dark:bg-gray-700 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-500 transition-all duration-300 rounded-full"
                style={{ width: `${download.percent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[9px] text-gray-500 dark:text-gray-400">
              <span>
                {download.status === 'starting' && 'Starting...'}
                {download.status === 'downloading' && `${download.percent}%`}
                {download.status === 'muxing' && 'Muxing...'}
              </span>
              <span>
                {download.bytesDownloaded > 0 && formatDownloadSize(download.bytesDownloaded)}
                {download.speed && ` · ${download.speed}`}
              </span>
            </div>
          </div>
        )}

        {/* Download complete */}
        {download?.status === 'complete' && (
          <p className="text-[9px] text-green-600 dark:text-green-400">
            Saved{download.fileSize ? ` (${formatDownloadSize(download.fileSize)})` : ''}
          </p>
        )}

        {/* Download error */}
        {download?.status === 'error' && (
          <p className="text-[9px] text-red-500 dark:text-red-400">
            {download.error ?? 'Download failed'}
          </p>
        )}

        {/* Download cancelled */}
        {download?.status === 'cancelled' && (
          <p className="text-[9px] text-gray-400 dark:text-gray-500">Cancelled</p>
        )}

        {/* Bridge not installed hint — shown on click */}
        {!download && bridgeStatus === 'not_installed' && showBridgeHint && (
          <p className="text-[9px] text-gray-400 dark:text-gray-500">
            FoxStream Bridge not installed.{' '}
            <button
              onClick={handleGetBridge}
              className="text-blue-500 hover:underline"
            >
              Get it here
            </button>
          </p>
        )}
      </div>
    </div>
  );
}
