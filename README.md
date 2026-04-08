# FoxStream

A Firefox extension that detects video streams on web pages and displays metadata in a popup. Phase 1 focuses on detection and display only — no downloading.

## Features

- Detects HLS (.m3u8), MP4, WebM, and MOV video streams
- Intercepts X/Twitter API responses to extract video data (including thumbnail, duration, quality variants)
- Detects HTTP media by Content-Type headers (catches CDN-served video without file extensions)
- Shows video thumbnail, title, duration, stream type, and quality options
- Deduplicates multiple URLs pointing to the same video (per-platform fingerprinting)
- Clears detected videos on page navigation
- Copy URL to clipboard or open in new tab
- Dark/light mode support

## Supported Platforms

| Platform | Detection Method | Status |
|----------|-----------------|--------|
| Reddit | URL sniffer (HLS master playlist) | Working |
| X/Twitter | Response body interception (GraphQL API JSON parsing) | Working |
| Twitch | URL sniffer | Working |
| Generic HLS | URL sniffer + Content-Type detection | Working |
| Generic MP4/WebM | URL sniffer + Content-Type detection | Working |

## Tech Stack

- **Runtime**: TypeScript (strict), React 18, Tailwind CSS v3
- **Build**: Vite 6 (three-pass build for background/content/popup)
- **Testing**: Vitest with jsdom for DOM tests
- **Target**: Firefox MV3 (minimum version 109)

## Development

```bash
# Install dependencies
npm install

# Build the extension
npm run build

# Run tests
npm test

# Type check
npm run type-check

# Watch mode for tests
npm run test:watch
```

## Loading in Firefox

1. Run `npm run build`
2. Open Firefox and navigate to `about:debugging`
3. Click "This Firefox" → "Load Temporary Add-on"
4. Select `dist/manifest.json`

## CLI Detection Script

A standalone script that detects video streams from a URL without the browser extension:

```bash
npm run detect -- <url>
# Example:
npm run detect -- https://www.reddit.com/r/videos/comments/...
```

Outputs JSON with detected streams, qualities, and duration. Works best for Reddit and generic sites with publicly accessible m3u8/mp4 URLs. X/Twitter requires browser cookies (use the extension instead).

## Architecture

```
┌─────────────────────────────────────────────────┐
│              INTERCEPTION LAYER                  │
│                                                  │
│  Layer A: URL Sniffer + HTTP Media               │
│  webRequest.onBeforeRequest (URL patterns)       │
│  webRequest.onHeadersReceived (Content-Type)     │
│                                                  │
│  Layer B: Response Body (X/Twitter only)         │
│  webRequest.filterResponseData                   │
│  Parses video_info from GraphQL JSON responses   │
└──────────────────────┬──────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────┐
│              STREAM REGISTRY                     │
│  Deduplication by URL + video fingerprint        │
│  Persists to browser.storage.local               │
│  Clears on navigation (webNavigation.onCommitted)│
└──────────────────────┬──────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────┐
│           METADATA ENRICHER                      │
│  Fetches HLS manifests → quality variants        │
│  Fetches sub-playlist → duration                 │
│  Queries content script → title, thumbnail       │
└──────────────────────┬──────────────────────────┘
                       │
                       ▼
┌─────────────────────────────────────────────────┐
│                POPUP UI                          │
│  React + Tailwind, 400px wide                    │
│  VideoCard, skeleton states, badges              │
│  Copy URL, Open in Tab, quality dropdown         │
└─────────────────────────────────────────────────┘
```

## Project Structure

```
foxstream2/
├── public/
│   ├── manifest.json          # Firefox MV3 manifest
│   └── icons/                 # Extension icons
├── src/
│   ├── background/
│   │   ├── index.ts           # Entry — wires all modules
│   │   ├── urlSniffer.ts      # URL pattern + Content-Type detection
│   │   ├── responseInterceptor.ts  # X/Twitter API JSON parsing
│   │   ├── streamRegistry.ts  # Dedup, state, badge, persistence
│   │   └── metadataEnricher.ts     # HLS parsing + content script queries
│   ├── content/
│   │   └── metadataExtractor.ts    # DOM metadata (og:title, thumbnail, duration)
│   ├── ui/
│   │   ├── popup.html / popup.tsx  # React popup root
│   │   └── components/             # VideoCard, EmptyState, badges, skeleton
│   ├── types/
│   │   └── index.ts           # All shared TypeScript types
│   └── utils/
│       └── url.ts             # URL resolution helper
├── scripts/
│   └── detect.ts              # CLI detection script
├── tests/
│   ├── unit/                  # Unit tests for all modules
│   ├── fixtures/              # m3u8 manifests, API response fixtures
│   └── setup.ts               # Browser API mocks
├── vite.config.ts             # Three-pass build (background/content/popup)
├── vitest.config.ts
├── tsconfig.json              # strict: true
└── tailwind.config.js
```
