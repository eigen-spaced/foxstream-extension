export type StreamType = 'hls' | 'mp4' | 'webm' | 'mov' | 'unknown';
export type StreamStructure = 'muxed' | 'demuxed' | 'unknown';
export type DetectionMethod = 'url-sniff' | 'response-body' | 'content-script';
export type Platform = 'twitter' | 'reddit' | 'twitch' | 'youtube' | 'generic';
export type OutputFormat = 'mp4' | 'webm' | 'mov';

export interface QualityVariant {
  label: string;
  bandwidth?: number;
  url: string;
  codecs?: string;
}

export interface DetectedVideo {
  id: string;
  tabId: number;
  tabUrl: string;
  platform: Platform;
  detectionMethod: DetectionMethod;

  streamType: StreamType;
  streamStructure: StreamStructure;
  manifestUrl: string;
  qualities: QualityVariant[];
  defaultQuality?: string;

  title?: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
  pageTitle?: string;

  detectedAt: number;
  metadataResolvedAt?: number;

  // HTTP media info (when detected via Content-Type header)
  contentType?: string;
  contentLength?: number;

  metadataStatus: 'pending' | 'resolved' | 'failed';
}

export interface PageMetadata {
  title: string;
  thumbnailUrl?: string;
  durationSeconds?: number;
}

export type BridgeStatus =
  | 'unchecked'
  | 'connected'
  | 'not_installed';

export type DownloadStatus =
  | 'starting'
  | 'downloading'
  | 'muxing'
  | 'complete'
  | 'error'
  | 'cancelled';

export interface DownloadInfo {
  id: string;
  videoId: string;
  status: DownloadStatus;
  percent: number;
  bytesDownloaded: number;
  speed?: string;
  phase?: string;
  filePath?: string;
  fileSize?: number;
  error?: string;
}

export type ExtensionMessage =
  | { type: 'GET_VIDEOS'; tabId: number }
  | { type: 'VIDEO_DETECTED'; video: DetectedVideo }
  | { type: 'VIDEO_UPDATED'; id: string; patch: Partial<DetectedVideo> }
  | { type: 'CLEAR_TAB'; tabId: number }
  | { type: 'GET_PAGE_METADATA' }
  | { type: 'CHECK_BRIDGE' }
  | { type: 'BRIDGE_STATUS'; status: BridgeStatus }
  | { type: 'DOWNLOAD_VIDEO'; video: DetectedVideo; selectedQuality: string; outputFormat: OutputFormat }
  | { type: 'CANCEL_DOWNLOAD'; downloadId: string }
  | { type: 'GET_DOWNLOADS' }
  | { type: 'DOWNLOAD_UPDATE'; download: DownloadInfo }
  | { type: 'DOWNLOADS_STATE'; downloads: DownloadInfo[] };
