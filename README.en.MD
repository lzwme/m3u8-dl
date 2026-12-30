[![@lzwme/m3u8-dl](https://nodei.co/npm/@lzwme/m3u8-dl.png)][npm-url]

# @lzwme/m3u8-dl

[![NPM version][npm-badge]][npm-url]
[![node version][node-badge]][node-url]
![license MIT](https://img.shields.io/github/license/lzwme/m3u8-dl)

[![build status](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml/badge.svg)](https://github.com/lzwme/m3u8-dl/actions/workflows/node-ci.yml)
[![npm download][download-badge]][download-url]
[![GitHub issues][issues-badge]][issues-url]
[![GitHub forks][forks-badge]][forks-url]
[![GitHub stars][stars-badge]][stars-url]

> **Language**: [English](README.en.md) | [中文简体](README.md)

A free, open-source, and powerful m3u8/HLS batch video downloader and recorder with multi-threaded downloading, HLS live recording, quality/audio-track/subtitle selection, play-while-downloading, WebUI management with subscriptions, multi-platform video parsing (with yt-dlp universal fallback), and more. Supports CLI, browser, desktop app, Docker deployment, and Node.js API integration.

## ✨ Features

### 🚀 Core Download Features

- **Multi-threaded Downloading**: Uses thread pool mode with customizable thread count, significantly improving download speed
- **Play-While-Downloading Mode**: Supports online playback using downloaded ts cache files without waiting for complete download
- **Batch Downloading**: Supports batch downloading of multiple m3u8 addresses, supports batch import from text files
- **Resume from Cache**: Failed downloads retain cache, retries only download failed segments, saving bandwidth and time
- **AES Encryption Support**: Automatically identifies and decrypts common AES-128 encrypted video streams
- **Multi-container Support**: Supports both MPEG-TS and fMP4 (m4s) segments, auto-detecting the container type and picking the matching merge strategy
- **EXT-X-MAP Support**: Automatically downloads the init segment (ftyp+moov) declared by `EXT-X-MAP`, fixing fMP4 (m4s) streams that cannot be decoded or merged
- **Format Conversion**: Automatically merges and converts downloaded ts/m4s segments to mp4 format ([ffmpeg](https://ffmpeg.org/download.html) recommended; fMP4 also works without ffmpeg by emitting a playable concatenated mp4)
- **Multi-format Support**: Supports downloading video files in mp4, mkv, and other formats
- **Segment Filtering**: Supports ignoring video segments in specified time ranges (e.g., skip intro and outro)
- **HLS Live Recording**: Records HLS live streams continuously into fragmented MP4; supports a recording duration limit (`0` records until stopped or the stream ends) and saves recorded data when pausing (requires ffmpeg)
- **Quality, Audio Tracks & Subtitles**: Select HLS quality, external audio tracks, and subtitle tracks; subtitles are saved as a sibling WebVTT file by default or can be embedded into the MP4
- **End-to-end Speed Limiting**: Set an average download speed limit per task (e.g. `500K`, `2M`) to avoid saturating your bandwidth
- **Multiple Download Backends**: Regular file downloads support switching between the **built-in downloader** and **aria2 RPC**, with task progress, speed limit, and headers synced to aria2
- **Failed Segment Tolerance**: Requires all segments to succeed by default; `--max-failed-ratio` allows a configurable failure ratio and outputs a `.partial` file while retaining the cache for resume
- **Media Library Organization**: Supports series naming templates (with auto-incrementing season/episode numbers) and optional Kodi-compatible NFO metadata generation

### 🌐 WebUI Download Management

- **Modern Interface**: Modern web interface built with Vue 3 + TypeScript, supporting light/dark themes
- **Real-time Progress**: Real-time display of download progress and status via WebSocket
- **Task Management**: Supports pausing, resuming, and deleting download tasks, supports batch operations
- **Download Center**: Centralized management of all download tasks, supports search and filtering
- **Subscriptions**: Periodically scans playback pages (configurable interval and sub-page filter regex), automatically queues newly discovered videos, and supports enable/disable and manual scan
- **Aggregated Collection-Site Search**: Configure multiple collection site APIs, search and aggregate results from all of them, then batch download selected episodes
- **Media Library Configuration**: Configure series name, season/episode numbers, naming templates, and NFO metadata when creating a task
- **Task Notifications**: Push messages on download success/failure via Webhook, Bark, Telegram, Feishu bot, or WeCom bot
- **Disk & Cache Management**: View segment cache and disk usage, and clean expired cache by retention days automatically or manually (merged videos are never deleted)
- **PWA & Mobile Access**: Supports PWA installation (requires a secure context such as HTTPS or localhost) and QR-code access to the WebUI from mobile devices
- **Configuration Management**: Visual configuration of download parameters (thread count, save directory, aria2, yt-dlp path, etc.)
- **Access Control**: Supports setting access password (token) to protect the service

![](examples/img/m3u8dl-webui-new.jpg)

### 🎬 Video Parsing Features

- **Multi-platform Support**: Supports parsing video sharing links from platforms like Douyin, Weibo, Pipixia, Bilibili, etc.
- **yt-dlp Universal Fallback**: Falls back to [yt-dlp](https://github.com/yt-dlp/yt-dlp) for unknown platforms or when a built-in parser fails; supports quality selection and automatic DASH audio/video stream merging (requires yt-dlp to be installed; bundled in the Docker image)
- **Watermark-free Download**: Automatically extracts watermark-free video addresses and downloads
- **Bilibili HD Quality**: Automatically merges DASH audio/video streams into an H.264/AAC mp4 (no login required)
- **Bilibili List Batch Download**: Supports multi-part videos, favorites, watch later, and UP space submission lists, with page range control such as `all` or `1,3-5`
- **Expired Direct-link Refresh**: Automatically re-parses the source page to obtain fresh URLs when a resolved direct link expires (e.g. HTTP 403)
- **External Parser Plugins**: Load custom parsers from local modules or npm packages to support more platforms (`--parser-plugin` / `M3U8DL_PARSER_PLUGINS`)
- **Smart Recognition**: Automatically recognizes video platforms and selects appropriate parsers

### 🔍 Smart m3u8 Address Extraction

- **Web Page Extraction**: Automatically extracts m3u8 addresses from video playback pages (WebUI new-download dialog or the `getM3u8Urls` API)
- **Deep Search**: Supports multi-level page search, automatically discovers video links
- **Batch Extraction**: Extract multiple video links at once, supports batch downloading

![](./examples/img/m3u8dl-web-browser.jpg)

### 🎯 Browser Userscript Capture Tool

- **Auto Capture**: Automatically intercepts and captures m3u8 and mp4 video links in web pages
- **Real-time Monitoring**: Monitors network requests (XMLHttpRequest, fetch, Performance API), automatically discovers video links
- **Smart Recognition**: Automatically recognizes video types (M3U8/MP4) and extracts video names
- **One-click Jump**: Supports one-click jump to M3U8-DL WebUI for downloading
- **Flexible Configuration**: Supports configuring exclusion URL rules to avoid capturing on specific pages
- **Draggable Panel**: Supports dragging to move panel position, automatically saves position
- **Link Management**: Supports copying links, clearing list, and other operations

> This is a Violentmonkey/Tampermonkey/Greasemonkey userscript that can automatically capture video links in browsers, working with M3U8-DL WebUI to provide a seamless download experience.

### 📺 Video Search Features

- **Collection Site Support**: Supports standard collection site APIs with interactive CLI search and download; the WebUI supports configuring multiple collection sites, aggregating search results, and batch downloading selected episodes
- **Cache Mechanism**: Automatically caches search history, supports continuing unfinished downloads

![](./examples/img/m3u8dl-search-demo.png)

### ▶️ Video Playback

- **Built-in Player**: Both WebUI and desktop client have built-in lightweight video players, can directly play downloaded or downloading videos online without waiting for completion.
- **Play-While-Downloading**: Supports automatic splicing of ts cache segments, can play while downloading, achieving "download and watch" experience.
- **Multi-format Support**: Player supports playback of mainstream video formats like mp4, ts, with drag, speed control, fullscreen, picture-in-picture, and other operations.
- **History**: Automatically records playback progress, supports resume playback, convenient for long video series watching.

> No need to rely on third-party players, you can directly watch downloaded content in the browser or client, improving convenience.

![](./examples/img/m3u8dl-video-play.jpg)

### 💻 Multiple Usage Methods

- **Command Line Tool**: Provides complete CLI commands with various parameter configurations
- **Node.js API**: Provides programming interface for easy integration into other projects
- **Web Service**: Supports starting as a web service, manage downloads through browser
- **Docker Deployment**: Multi-architecture Docker image (with ffmpeg and yt-dlp bundled) for one-click server deployment
- **Electron Desktop App**: Supports packaging as desktop application with built-in browser functionality

### 🌍 Internationalization Support

- Supports Chinese and English multi-language
- Both command line and WebUI support language switching

## 📦 Installation

**Method 1: Global Installation with Node.js**

Use as a CLI command-line tool.

```bash
npm i -g @lzwme/m3u8-dl
m3u8dl -h
```

Or use `npx` to run directly:

```bash
npx @lzwme/m3u8-dl -h
```

**Method 2: Desktop Application Download**

Install as a PC client. Easy to use, suitable for most regular users, with built-in browser functionality to automatically extract video addresses. Download the latest version from one of the following addresses:

- [https://m3u8-player.lzw.me/download.html](https://m3u8-player.lzw.me/download.html)
- [https://github.com/lzwme/m3u8-dl/releases](https://github.com/lzwme/m3u8-dl/releases)

## 📖 Usage Guide

> **Tip**: `ffmpeg` is optional — without it basic segment downloading still works, but format remuxing, DASH audio/video merging, live recording, subtitle embedding, and similar features are limited (failures in these optional steps only emit warnings). Use `--ffmpeg-path` to specify a path, and the WebUI can also download a managed build on demand.
> Using yt-dlp fallback parsing requires [yt-dlp](https://github.com/yt-dlp/yt-dlp) to be installed (bundled in the Docker image); use `--ytdlp-path` to specify its path.

### Segment Containers and Merge Strategies

HLS segments are not always `.ts`. The container type is auto-detected and the matching merge strategy is applied:

| Container | Typical segments | Merge strategy | Without ffmpeg |
| --- | --- | --- | --- |
| `fmp4` | `.m4s` / `.mp4` (playlist contains `EXT-X-MAP`) | Concatenate the init segment (ftyp+moov) with all segments, then losslessly remux to a standard mp4 (`-c copy -movflags +faststart`) | Emits the concatenated fragmented MP4, which is generally playable |
| `ts` | `.ts` / `.m2ts` | Remux to mp4 with the ffmpeg `concat` demuxer | Binary concatenation into a `.ts` file |

About `EXT-X-MAP`:

- fMP4 segments only contain `moof`+`mdat`; the codec parameters (`ftyp`+`moov`) live in the init segment declared by `EXT-X-MAP`;
- Without the init segment, no segment can be decoded and merging fails (ffmpeg reports `Invalid data found when processing input`);
- The init segment is downloaded while parsing the playlist and prepended automatically when merging;
- The locally generated playlist for play-while-downloading also emits `#EXT-X-MAP`, so browser playback works as well.

Byte-range addressed playlists (`EXT-X-BYTERANGE`, where all segments share one file and differ only by byte range) are also fully supported,
avoiding the huge waste of re-downloading the whole media file for every segment.

### Using as CLI Command Line Tool

View all available commands and options:

```bash
m3u8dl --help
```

#### Basic Download

```bash
# Download a single m3u8 file
m3u8dl https://example.com/video.m3u8

# Specify filename and save directory
m3u8dl https://example.com/video.m3u8 --filename "My Video" --save-dir "./downloads"

# Enable play-while-downloading mode
m3u8dl https://example.com/video.m3u8 --play

# Set thread count (default: CPU cores * 2)
m3u8dl https://example.com/video.m3u8 --thread-num 8

# Limit average download speed per task (e.g. 500K, 2M)
m3u8dl https://example.com/video.m3u8 --max-speed 2M

# Don't convert to mp4 (only download ts segments)
m3u8dl https://example.com/video.m3u8 --no-convert

# Ignore specified time segments (e.g., skip first 30 seconds and last 60 seconds)
m3u8dl https://example.com/video.m3u8 --ignore-segments "0-30,END-60"
```

#### Live Recording, Subtitles & Audio Tracks

```bash
# Record an HLS live stream to fragmented MP4 (requires ffmpeg; 0 records until stopped or the stream ends)
m3u8dl "https://example.com/live.m3u8" --live --live-duration 3600

# Select quality (best, worst, 1080, 720, or an exact BANDWIDTH)
m3u8dl "https://example.com/master.m3u8" --quality 1080

# Select an external audio track (name, language, or groupId:name; none disables it)
m3u8dl "https://example.com/master.m3u8" --audio-track zh

# Download a subtitle track (saved as a sibling WebVTT file unless --embed-subtitle is set)
m3u8dl "https://example.com/master.m3u8" --subtitle default --embed-subtitle
```

#### Batch Download

**Method 1: Command Line Parameters**

```bash
# Download multiple files, use | to separate filename and URL
m3u8dl "Episode 1|https://example.com/ep1.m3u8" "Episode 2|https://example.com/ep2.m3u8" --filename "Series Name"
```

**Method 2: Batch Import from Text File**

Create a `series-list.txt` file with the following format (use `$` to separate filename and URL):

```txt
Episode 1$https://example.com/ep1.m3u8
Episode 2$https://example.com/ep2.m3u8
Episode 3$https://example.com/ep3.m3u8
```

Then execute:

```bash
m3u8dl series-list.txt --filename "Series Name"
```

#### Series Organization & NFO Metadata

```bash
# Group by series name, auto-increment episode numbers in batch downloads, and generate Kodi NFO metadata
m3u8dl "Episode 1|https://example.com/ep1.m3u8" "Episode 2|https://example.com/ep2.m3u8" \
  --series "Series Name" --season 1 --episode 1 --nfo

# Custom media library naming template: {series}, {season:02}, {episode:02}, {title}, {year}, {author}
m3u8dl "https://example.com/ep1.m3u8" --series "Series Name" --name-template "{series}/Season {season:02}/{series} - S{season:02}E{episode:02}"
```

#### Video Parsing Download

Supports sharing links from platforms like Douyin, Weibo, Pipixia, Bilibili, etc.; unknown platforms and built-in parser failures automatically fall back to yt-dlp:

```bash
# Douyin video sharing link
m3u8dl "https://v.douyin.com/xxxxx/" --type parser

# Weibo video sharing link (pass cookies etc. via -H)
m3u8dl "https://weibo.com/xxxxx" --type parser

# Bilibili video (supports BV ids, b23.tv short links and multi-part videos)
m3u8dl "https://www.bilibili.com/video/BV1x411c7mD" --type parser
m3u8dl "https://b23.tv/xxxxx" --type parser

# Inspect parsed video info
m3u8dl info "https://www.bilibili.com/video/BV1x411c7mD"

# Bilibili multi-part and account list batch downloads (all or 1,3-5; favorites/watch later/UP space lists require a Cookie in headers)
m3u8dl "https://www.bilibili.com/video/BV1x411c7mD" --type parser --bilibili-pages all
m3u8dl "https://space.bilibili.com/<mid>/video" --type parser --bilibili-pages 1-10

# Use yt-dlp fallback for unknown platforms or failed built-in parsing, with quality selection
m3u8dl "https://example.com/video/123" --type parser --quality 1080 --ytdlp-path /usr/local/bin/yt-dlp

# Load external parser plugins (local module paths or npm package names, space-separated)
m3u8dl "https://example.com/video/123" --type parser --parser-plugin ./my-parser.js
```

> Without logging in, Bilibili streams are limited to 1080P. Supplying a Bilibili cookie (`SESSDATA`) in the configuration unlocks higher quality and member-only content.
> DASH audio/video streams are merged into an mp4 automatically, which requires `ffmpeg` to be available on the system.
> Expired resolved direct links are automatically refreshed from the source page; parser plugins can also be loaded for the server via the `M3U8DL_PARSER_PLUGINS` environment variable.

#### Regular File Downloads & aria2 RPC

```bash
# Download a regular file (mp4/mkv etc.) with the built-in downloader
m3u8dl "https://example.com/video.mp4" --type file

# Switch to the aria2 RPC backend (start aria2 with RPC enabled first)
m3u8dl "https://example.com/video.mp4" --type file \
  --download-backend aria2 \
  --aria2-rpc-url http://127.0.0.1:6800/jsonrpc \
  --aria2-secret your-aria2-secret
```

#### Extract m3u8 Address from Web Page

In the WebUI "New Download" dialog, enter a playback page URL and click "Extract" to automatically discover m3u8/mp4 addresses on the page; the "Subscriptions" feature also uses the same capability to periodically scan playback/list pages. For programmatic use, see the API example below:

```ts
const urls = await getM3u8Urls({
  url: 'https://example.com/play/12345',
  headers: { 'User-Agent': 'Mozilla/5.0...' },
  deep: 2, // Search depth
});
```

#### Video Search Download

```bash
# View search command help
m3u8dl search --help

# Specify collection site API and search download (will cache API address)
m3u8dl search -u https://api.example.com/provide/vod/

# Search keyword directly
m3u8dl search "keyword" -u https://api.example.com/provide/vod/
```

> **Disclaimer**: The above are examples only. Please search for available collection site APIs yourself. This tool is only for technical research and learning purposes and does not provide any specific resource information.

#### Common Command Line Options

| Option | Description |
|--------|-------------|
| `-f, --filename <name>` | Specify filename (defaults to URL md5; sequence numbers are appended for multiple URLs) |
| `-n, --thread-num <number>` | Set download thread count (default: CPU cores * 2) |
| `--max-speed <speed>` | Average download speed limit per task; supports bytes or `K`/`M`/`G`, e.g. `500K`, `2M` |
| `-p, --play` | Enable play-while-downloading mode |
| `-T, --type <type>` | Download type: `m3u8`, `file`, `parser` (auto-detected by default) |
| `-C, --cache-dir <dirpath>` | Specify cache directory |
| `-S, --save-dir <dirpath>` | Specify save directory |
| `--no-convert` | Don't convert to mp4 |
| `--no-del-cache` | Don't delete cache after download completes |
| `--force` / `-F` | Force mode: keep downloading/generating even when the file already exists |
| `--max-failed-ratio <ratio>` | Allowed failed segment ratio (0-1); default 0 requires all segments to succeed |
| `--no-progress` | Don't print progress information |
| `--quality <quality>` | HLS quality: `best`, `worst`, `1080`, `720`, or an exact `BANDWIDTH` |
| `--audio-track <name>` | HLS external audio track: name, language, or `groupId:name`; `none` disables it |
| `--subtitle <name>` | HLS subtitle track: `default`, name, language, or `groupId:name` |
| `--embed-subtitle` | Embed subtitles into the MP4 (otherwise saved as a sibling WebVTT file) |
| `--live` | Continuously record HLS live streams to fragmented MP4 (requires ffmpeg) |
| `--live-duration <seconds>` | Live recording duration in seconds; `0` records until stopped or the stream ends |
| `--series <name>` | Series name for library grouping; episode numbers increment in batch downloads |
| `--season <number>` | Season number (default 1) |
| `--episode <number>` | Starting episode number (default 1) |
| `--episode-title <title>` | Episode title used by naming templates and NFO metadata |
| `--name-template <template>` | Naming template supporting `{series}`, `{season:02}`, `{episode:02}`, `{title}`, `{year}`, `{author}` |
| `--nfo` | Generate a sibling Kodi NFO metadata file after a successful download |
| `--plot <text>` / `--year <year>` / `--cover <url>` / `--author <name>` | Additional metadata written to NFO |
| `--ffmpeg-path <path>` | Specify ffmpeg path (defaults to ffmpeg in PATH) |
| `--ytdlp-path <path>` | Specify yt-dlp path for unknown platforms and parser fallback |
| `--bilibili-pages <pages>` | Bilibili page/list range: `all` or `1,3-5` |
| `--download-backend <backend>` | Regular file download backend: `builtin` (default) or `aria2` |
| `--aria2-rpc-url <url>` | aria2 JSON-RPC URL (default `http://127.0.0.1:6800/jsonrpc`) |
| `--aria2-secret <secret>` | aria2 RPC secret |
| `--parser-plugin <paths...>` | Load external parser plugins (local module paths or npm package names, space-separated) |
| `-H, --headers <headers>` | Set request headers (JSON or one `Key: Value` per line) |
| `-I, --ignore-segments <time>` | Ignore specified time segments, e.g. `0-10,20-30` |
| `--debug` / `--silent` | Enable debug mode / silent mode |
| `--lang <lang>` | Set language (`zh-CN`/`en`) |

### WebUI Download Management

Start web service to manage download tasks through browser:

```bash
# Start service (default port 6600)
m3u8dl server

# Specify port and access password
m3u8dl server -p 8080 -t "your-secret-token"
```

After starting, visit `http://localhost:6600` in your browser to use WebUI.

**WebUI Main Features:**

- 📥 Create download tasks (m3u8 links, regular mp4 files, Douyin/Weibo/Pipixia/Bilibili share links, yt-dlp fallback parsing for unknown platforms, and web page extraction)
- 🎬 Live recording, quality/audio-track/subtitle selection, series organization, and NFO metadata configuration
- 📊 View download progress and speed in real-time
- ⏸️ Pause/resume/delete tasks, with batch operations and queue clearing
- 🔍 Search and filter tasks
- 📁 View completed downloads and media library
- 📡 Playback page subscriptions: periodic scans automatically queue newly discovered videos
- 🧩 Aggregated collection-site search: manage multiple collection site APIs, search and batch download selected episodes
- 🔔 Task notifications: Webhook, Bark, Telegram, Feishu bot, and WeCom bot
- 💾 Disk & cache management: view usage and clean expired segment cache by retention days
- 📱 PWA and mobile QR-code access (PWA installation requires a secure context such as HTTPS or localhost)
- ⚙️ Configuration management: visual configuration of download parameters (thread count, save directory, aria2, yt-dlp path, notifications, etc.)
- 🌗 Light/dark themes and Chinese/English UI

**Environment Variable Configuration:**

```bash
# Set port
export DS_PORT=6600

# Set access password. Leave empty to disable auth — then never expose the port.
export DS_SECRET=your-secret-token

# Listen address. Default 127.0.0.1 (local only); use 0.0.0.0 for LAN access.
export DS_HOST=0.0.0.0

# Base directory, default ~/.m3u8-dl. Derives cache/, bin/ and log/ beneath it.
export DS_BASE_DIR=/data/m3u8-dl

# Set save directory
export DS_SAVE_DIR=./downloads

# Set cache directory (segments, config.json, cache.json). Default $DS_BASE_DIR/cache
export DS_CACHE_DIR=./cache

# Set log directory. Default $DS_BASE_DIR/log
export DS_LOG_DIR=./log
export DS_LOG_RETENTION_DAYS=7

# Set ffmpeg path
export DS_FFMPEG_PATH=/usr/local/bin/ffmpeg

# Set yt-dlp path (unknown platforms and parser fallback)
export DS_YTDLP_PATH=/usr/local/bin/yt-dlp

# Switch regular file downloads to aria2 RPC
export DS_DOWNLOAD_BACKEND=aria2
export DS_ARIA2_RPC_URL=http://127.0.0.1:6800/jsonrpc
export DS_ARIA2_SECRET=your-aria2-secret

# Expired cache retention days (0 disables automatic cleanup)
export DS_CACHE_RETENTION_DAYS=7

# Task terminal notification example: Webhook (events: all / success / error)
export DS_NOTIFY_TYPE=webhook
export DS_NOTIFY_EVENTS=all
export DS_NOTIFY_WEBHOOK_URL=https://example.com/webhook

# Enable debug mode
export DS_DEBUG=1

# Since 1.15 file access is always limited to download/cache directories;
# this variable is a no-op kept only for backward compatibility.
export DS_LIMTE_FILE_ACCESS=1
```

> Notification channels also include `bark`, `telegram`, `feishu`, and `wecom`; the corresponding `DS_NOTIFY_*` variables and most configuration options can also be set in the WebUI settings page.

### Integration as Node.js API

Call related APIs in your project. Code examples:

```ts
import { m3u8Download, m3u8BatchDownload, VideoParser, getM3u8Urls } from '@lzwme/m3u8-dl';

// Example 1: Single file download
const result = await m3u8Download('https://example.com/video.m3u8', {
  filename: 'My Video',
  saveDir: './downloads',
  threadNum: 8,
  debug: true,
});

if (result.errmsg) {
  console.error('Download failed:', result.errmsg);
} else {
  console.log('Download successful:', result.filepath);
}

// Example 2: Batch download
const fileList = [
  'Episode 1$https://example.com/ep1.m3u8',
  'Episode 2$https://example.com/ep2.m3u8',
];
await m3u8BatchDownload(fileList, {
  filename: 'Series Name',
  threadNum: 4,
});

// Example 3: Video parsing download (Douyin, Weibo, Bilibili, etc.)
const parser = new VideoParser();
const parseResult = await parser.parse('https://v.douyin.com/xxxxx/');
if (parseResult.data) {
  console.log('Video title:', parseResult.data.title);
  console.log('Video URL:', parseResult.data.url);

  // Download video
  await parser.download('https://v.douyin.com/xxxxx/', {
    filename: parseResult.data.title,
  });
}

// Example 4: Extract m3u8 addresses from web page
const urls = await getM3u8Urls({
  url: 'https://example.com/play/12345',
  headers: {
    'User-Agent': 'Mozilla/5.0...',
  },
  deep: 2, // Search depth
});
console.log('Extracted addresses:', Array.from(urls.keys()));

// Example 5: Live recording, with an optional explicit ffmpeg path
await m3u8Download('https://example.com/live.m3u8', {
  filename: 'Live Recording',
  live: true, // record as fragmented MP4 in live mode (requires ffmpeg)
  liveDuration: 3600, // seconds; 0 records until stopped or the stream ends
  ffmpegPath: '/usr/local/bin/ffmpeg', // defaults to ffmpeg in PATH when omitted
});

// Example 5.1: Subtitles/audio tracks, speed limit, download backend options, etc.
await m3u8Download('https://example.com/master.m3u8', {
  filename: 'Video with Subtitles',
  quality: 1080,
  audioTrack: 'zh',
  subtitle: 'default',
  embedSubtitle: true, // otherwise saved as a sibling WebVTT file
  maxSpeed: '2M',
  saveDir: './downloads',
});

// Example 5.2: Load external parser plugins (or via the M3U8DL_PARSER_PLUGINS environment variable)
await VideoParser.loadPlugins(['./my-parser.js']);

// Example 6: Parse a playlist to inspect the container type and init segment
const m3u8Info = await parseM3U8('https://example.com/video.m3u8', './cache');
console.log('Segment container:', m3u8Info.container); // 'ts' | 'fmp4'
console.log('Init segment (EXT-X-MAP):', m3u8Info.initSegment);

// Example 7: Extend with a custom merge strategy (e.g. remux fMP4 into mkv)
import { registerMerger } from '@lzwme/m3u8-dl';
registerMerger({
  name: 'fmp4-to-mkv',
  container: 'fmp4',
  priority: 40, // higher than the built-in fmp4 merger
  support: ctx => ctx.ffmpegSupport,
  async merge(ctx) {
    // ctx.files holds the downloaded segment files, ctx.m3u8Info.initSegment the init segment
    // return the produced file path, or an empty string to let the next merger try
    return '';
  },
});
```

### Docker Deployment

#### Using Docker Command

```bash
# Pull image
docker pull renxia/m3u8-dl:latest

# Run container
docker run --rm -it \
  -v ./data:/app/data \
  -p 6600:6600 \
  -e DS_PORT=6600 \
  -e DS_SECRET=your-secret-token \
  renxia/m3u8-dl:latest
```

> **Upgrading from the old Docker data layout**: Data now lives under `/app/data` (`cache/`, `bin/`, `log/`, `downloads/`). Before upgrading, migrate old mounts with `mkdir -p data && mv cache data/cache && mv downloads data/downloads` (and `mv log data/log` if present), or keep old paths by explicitly setting `DS_CACHE_DIR=/app/cache`, `DS_SAVE_DIR=/app/downloads`, and `DS_LOG_DIR=/app/log`.

#### Using Docker Compose

Create `docker-compose.yml` file:

```yml
services:
  m3u8-dl:
    image: renxia/m3u8-dl:latest
    container_name: m3u8-dl
    volumes:
      # All persisted data in one place: cache/, bin/, log/, downloads/
      - ./data:/app/data
    ports:
      - '6600:6600'
    environment:
      DS_PORT: '6600'
      # Containers are meant for LAN access, so listen on all interfaces
      DS_HOST: '0.0.0.0'
      # Base directory. cache/, bin/, log/ and config.json derive beneath it,
      # so DS_CACHE_DIR / DS_LOG_DIR / DS_FFMPEG_DIR are not needed.
      DS_BASE_DIR: '/app/data'
      # saveDir does not derive from DS_BASE_DIR automatically, so point it into the data volume
      DS_SAVE_DIR: '/app/data/downloads'
      DS_SECRET: '' # Set access password. Empty means anyone can access it.
      DS_DEBUG: ''
      DS_FFMPEG_PATH: ''  # Leave empty to use ffmpeg from system PATH
      DS_LIMTE_FILE_ACCESS: '1' # No-op: access is limited to download/cache dirs
    restart: unless-stopped
```

Start service:

```bash
docker-compose up -d
```

After successful deployment, visit `http://your-server-ip:6600` in your browser to use.

> **Tip**: The Docker image bundles `ffmpeg` and `yt-dlp` (with a Python 3 runtime), so live recording, subtitle embedding, and yt-dlp fallback parsing work out of the box with no extra installation. The image also includes [AriaNg](https://github.com/mayswind/AriaNg) static resources and is built for multiple architectures (amd64 / arm64 / arm/v6 / arm/v7).

### Electron Desktop Application

The project supports packaging as an Electron desktop application with richer features:

- 🖥️ Native desktop experience
- 🌐 Built-in browser, supports extracting video links from web pages
- 📱 System tray support
- 🔄 Auto-update functionality

Download the built application:

- https://m3u8-player.lzw.me/download.html
- https://github.com/lzwme/m3u8-dl/releases

### Browser Script Installation and Usage

**Installation Steps:**

1. Install browser extension (choose one):
   - [Violentmonkey](https://violentmonkey.github.io/) (【Recommended】Open-source alternative)
   - [Tampermonkey](https://www.tampermonkey.net/) (Supports Chrome, Firefox, Edge, Safari, etc.)
   - [Greasemonkey](https://www.greasespot.net/) (Firefox only)

2. Install script:
   - Open userscript manager (Violentmonkey/Tampermonkey) management panel
   - Click "Add new script"
   - Copy content from `client/m3u8-capture.user.js` file
   - Paste into editor and save
   - Or directly visit the link in browser: [https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js](https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js)

3. Configure WebUI address:
   - Visit any web page, click the 🎬 icon in the top right corner to open the capture panel
   - Click the settings button ⚙️
   - Enter your M3U8-DL WebUI address (e.g., `http://localhost:6600`)
   - Save settings

**Feature Description:**

- **Auto Capture**: The script automatically monitors network requests in web pages, when m3u8 or mp4 video links are detected, automatically adds them to the list
- **Video Name Extraction**: Prioritizes extracting video names from page `h1`, `h2`, or `document.title`
- **Jump to Download**: Click the "Jump to Download" button to automatically jump to M3U8-DL WebUI and fill in video link and name (format: `url|name`)
- **Exclusion Rules**: In settings, you can configure exclusion URL rule list, matching URLs will not show panel and will not capture video links
  - Supports plain string matching (contains match)
  - Supports regular expressions (starts and ends with `/`, e.g., `/example\.com/`)

**Usage Example:**

1. Visit video playback page
2. Script automatically captures video links, displayed in the panel in the bottom right corner
3. Click "Jump to Download" button
4. Automatically jumps to M3U8-DL WebUI, video link and name are automatically filled
5. Click "Start Download" in WebUI

**Exclusion Rule Configuration Example:**

```
localhost:6600
127.0.0.1
/example\.com/
admin
```

> **Tip**: The script automatically excludes WebUI address pages to avoid capturing in WebUI pages. You can also manually add more exclusion rules.

## 🛠️ Tech Stack

- **Backend**: Node.js + TypeScript + Express + WebSocket
- **Frontend**: Vue 3 + TypeScript + Vite + Pinia + TailwindCSS
- **Desktop App**: Electron
- **Code Quality**: Biome (Linter & Formatter)
- **Build Tool**: TypeScript Compiler

## 💻 Development Guide

### Local Development

```bash
# Clone project
git clone https://github.com/lzwme/m3u8-dl.git
cd m3u8-dl

# Install dependencies
pnpm install

# Development mode (watch file changes and auto-compile)
pnpm dev

# Build project
pnpm build

# Code check
pnpm lint

# Run tests (lint + type check + unit tests)
pnpm test

# Code format
pnpm format

# Fix code issues
pnpm fix
```

Build desktop application:

```bash
# Enter application directory
cd packages/m3u8dl-app

# Install dependencies
pnpm install

# Run in development mode
pnpm dev

# Build application
pnpm build
```

### Project Structure

```
m3u8-dl/
├── src/              # Source code (TypeScript)
│   ├── cli.ts        # Command line entry
│   ├── lib/          # Core library
│   ├── server/       # Web service
│   ├── video-parser/ # Video parser
│   └── types/        # Type definitions
├── packages/
│   ├── frontend/     # Vue 3 frontend project
│   ├── m3u8dl-app/   # Electron desktop application
│   └── m3u8-capture/ # Browser userscript (TypeScript + Vite)
├── cjs/              # Compiled CommonJS code
└── client/           # Frontend build output
    └── m3u8-capture.user.js  # Browser video address capture userscript (built from packages/m3u8-capture)
```

### Contributing

Welcome to submit Issues and Pull Requests!

1. [Fork](https://github.com/lzwme/m3u8-dl/fork) this project
2. Create feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to branch (`git push origin feature/AmazingFeature`)
5. Open Pull Request

**Welcome to contribute ideas and code!** 🎉

## 📚 Related Resources

- [ffmpeg Download](https://ffmpeg.org/download.html) - Video processing tool
- [m3u8 Format Specification](https://en.wikipedia.org/wiki/M3U) - M3U8 playlist format
- [Project Changelog](./CHANGELOG.md) - View version update history

## 🙏 Acknowledgments

Thanks to the following projects for inspiration and reference:

- [m3u8-multi-thread-downloader](https://github.com/sahadev/m3u8Downloader)
- [m3u8Utils](https://github.com/liupishui/m3u8Utils)

## License

`@lzwme/m3u8-dl` is released under the MIT license.

This plugin is developed and maintained by [Zhiwen Studio](https://lzw.me).

[stars-badge]: https://img.shields.io/github/stars/lzwme/m3u8-dl.svg
[stars-url]: https://github.com/lzwme/m3u8-dl/stargazers
[forks-badge]: https://img.shields.io/github/forks/lzwme/m3u8-dl.svg
[forks-url]: https://github.com/lzwme/m3u8-dl/network
[issues-badge]: https://img.shields.io/github/issues/lzwme/m3u8-dl.svg
[issues-url]: https://github.com/lzwme/m3u8-dl/issues
[npm-badge]: https://img.shields.io/npm/v/@lzwme/m3u8-dl.svg?style=flat-square
[npm-url]: https://npmjs.com/package/@lzwme/m3u8-dl
[node-badge]: https://img.shields.io/badge/node.js-%5E22.13%20%7C%7C%20%3E%3D24-green.svg?style=flat-square
[node-url]: https://nodejs.org/download/
[download-badge]: https://img.shields.io/npm/dm/@lzwme/m3u8-dl.svg?style=flat-square
[download-url]: https://npmjs.com/package/@lzwme/m3u8-dl
[bundlephobia-url]: https://bundlephobia.com/result?p=@lzwme/m3u8-dl@latest
[bundlephobia-badge]: https://badgen.net/bundlephobia/minzip/@lzwme/m3u8-dl@latest
