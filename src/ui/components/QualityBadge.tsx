import type { StreamType } from '@/types';

const BADGE_STYLES: Record<StreamType, string> = {
  hls: 'bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-200',
  mp4: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
  webm: 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200',
  mov: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200',
  unknown: 'bg-gray-100 text-gray-800 dark:bg-gray-700 dark:text-gray-300',
};

const BADGE_LABELS: Record<StreamType, string> = {
  hls: 'HLS',
  mp4: 'MP4',
  webm: 'WebM',
  mov: 'MOV',
  unknown: 'Video',
};

export function QualityBadge({ streamType }: { streamType: StreamType }) {
  return (
    <span
      className={`px-1.5 py-0.5 text-[10px] font-semibold uppercase rounded ${BADGE_STYLES[streamType]}`}
    >
      {BADGE_LABELS[streamType]}
    </span>
  );
}
