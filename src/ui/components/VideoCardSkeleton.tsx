export function VideoCardSkeleton() {
  return (
    <div className="flex gap-2 px-3 py-2 animate-pulse">
      <div className="flex-shrink-0 w-20 h-14 rounded bg-gray-200 dark:bg-gray-700" />
      <div className="flex-1 flex flex-col gap-1">
        <div className="h-3 w-3/4 rounded bg-gray-200 dark:bg-gray-700" />
        <div className="h-2.5 w-1/2 rounded bg-gray-200 dark:bg-gray-700" />
        <div className="h-4 w-24 rounded bg-gray-200 dark:bg-gray-700" />
      </div>
    </div>
  );
}
