import { StrictMode, useCallback, useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import browser from "webextension-polyfill"
import type { DetectedVideo, ExtensionMessage } from "@/types"
import { VideoCard } from "./components/VideoCard"
import { EmptyState } from "./components/EmptyState"
import { useBridgeStatus } from "./hooks/useBridgeStatus"
import { useDownloads } from "./hooks/useDownloads"
import "./styles.css"

function Popup() {
  const [videos, setVideos] = useState<DetectedVideo[]>([])
  const [tabId, setTabId] = useState<number | null>(null)
  const { status: bridgeStatus } = useBridgeStatus()
  const { downloads, handleDownloadUpdate, startDownload, cancelDownload } = useDownloads()

  useEffect(() => {
    async function init() {
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true,
      })
      if (!tab?.id) return
      setTabId(tab.id)

      const response = await browser.runtime.sendMessage({
        type: "GET_VIDEOS",
        tabId: tab.id,
      })
      if (Array.isArray(response)) {
        setVideos(response)
      }
    }
    init()
  }, [])

  useEffect(() => {
    function handleMessage(msg: unknown): true {
      const m = msg as ExtensionMessage
      if (m.type === "VIDEO_DETECTED") {
        setVideos((prev) => {
          if (prev.some((v) => v.id === m.video.id)) return prev
          return [...prev, m.video]
        })
      }
      if (m.type === "VIDEO_UPDATED") {
        setVideos((prev) =>
          prev.map((v) => (v.id === m.id ? { ...v, ...m.patch } : v))
        )
      }
      if (m.type === "DOWNLOAD_UPDATE") {
        handleDownloadUpdate((m as { download: import("@/types").DownloadInfo }).download)
      }
      return true
    }
    browser.runtime.onMessage.addListener(handleMessage)
    return () => browser.runtime.onMessage.removeListener(handleMessage)
  }, [handleDownloadUpdate])

  const handleClear = useCallback(() => {
    if (tabId === null) return
    browser.runtime.sendMessage({ type: "CLEAR_TAB", tabId })
    setVideos([])
  }, [tabId])

  return (
    <div className="flex flex-col h-96 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-200 dark:border-gray-700">
        <h1 className="text-lg font-bold text-teal-700 dark:text-teal-400">
          FoxStream
        </h1>
        <div className="flex items-center gap-3">
          {videos.length > 0 && (
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {videos.length} video{videos.length !== 1 ? "s" : ""}
            </span>
          )}
          {videos.length > 0 && (
            <button
              onClick={handleClear}
              className="text-gray-400 hover:text-red-500 transition-colors"
              title="Clear all"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-4 w-4"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M9 2a1 1 0 00-.894.553L7.382 4H4a1 1 0 000 2v10a2 2 0 002 2h8a2 2 0 002-2V6a1 1 0 100-2h-3.382l-.724-1.447A1 1 0 0011 2H9zM7 8a1 1 0 012 0v6a1 1 0 11-2 0V8zm5-1a1 1 0 00-1 1v6a1 1 0 102 0V8a1 1 0 00-1-1z"
                  clipRule="evenodd"
                />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Video list */}
      <div className="flex-1 overflow-y-auto">
        {videos.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {videos.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                bridgeStatus={bridgeStatus}
                download={downloads.get(video.id)}
                onDownload={(quality, format) => startDownload(video.id, video, quality, format)}
                onCancel={(downloadId) => cancelDownload(downloadId)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

const root = document.getElementById("root")
if (root) {
  createRoot(root).render(
    <StrictMode>
      <Popup />
    </StrictMode>
  )
}
