---
name: m3u8-media-downloader
description: Use @lzwme/m3u8-dl for media download and video info parsing. Use when the user mentions video/music download (m3u8/HLS/mp4/mp3 or 抖音/皮皮虾/微博/B站视频), or 获取视频信息、解析视频链接, and a video/music URL is present.
version: "1.9.0"
author: "renxia (https://lzw.me)"
license: "MIT"
repository: "https://github.com/lzwme/m3u8-dl"
metadata:
  {
    "openclaw":
      {
        "emoji": "🎞️",
        "requires": { "bins": ["m3u8dl", "ffmpeg"] },
        "install":
          [
            {
              "id": "node",
              "kind": "node",
              "formula": "@lzwme/m3u8-dl@1.9.0",
              "bins": ["m3u8dl"],
              "label": "Install m3u8-downloader CLI (node)",
            },
          ],
      },
  }
---

# m3u8-downloader

Download m3u8/mp4 video and mp3/music, support 抖音、皮皮虾、微博、B站 sharing links. Multi-thread download, WebUI, batch and Node API.

Example:

> 使用 m3u8-media-downloader 下载抖音视频/获取该视频详情：https://v.douyin.com/CW1iv0GeSJM/

## Main capabilities

- **m3u8/HLS & mp4** — download and merge to mp4 (ffmpeg required for ts→mp4)
- **Music** — mp3/m4a from m3u8/stream sources
- **抖音/皮皮虾/微博/B站** — parse or download sharing links (Bilibili DASH streams are merged into mp4, ffmpeg required)

## CLI

```bash
# 推荐方式：固定版本执行
m3u8dl <urls...> [options]
m3u8dl info <url>        # 解析视频信息
m3u8dl server            # 启动 WebUI (http://localhost:6600)
```

### Key options

| Option | Description |
|--------|-------------|
| `-f, --filename <name>` | Specify the save name of the downloaded file. Default is url md5 value. If multiple url addresses are specified, sequence numbers will be added at the end |
| `-n, --thread-num <number>` | Concurrent download thread count. Default is cpu * 2. Can set different values to observe download effects |
| `-S, --save-dir <dirpath>` | Path to save downloaded files. Default is current directory |
| `-T, --type <type>` | Specify download type. Default is auto-detect based on URL. If batch downloading multiple different URL types, do not set this. Options: m3u8, file, parser |
| `-H, --headers <headers>` | Custom request headers. Format: key1=value1\nkey2=value2 |
| `--ffmpeg-path <path>` | Specify ffmpeg executable file path. If not specified, will try to use ffmpeg from system PATH |
| `<m3u8Urls...>` | m3u8 url. Can also be a local txt file specifying a group of m3u8 URLs, suitable for batch download scenarios |
| `--silent` | Enable silent mode. |
| `--debug` | Enable debug mode. |
| `--max-speed <speed>` | Average download speed limit per task. Accepts bytes or K/M/G suffixes, e.g. 500K or 2M. Unlimited by default |
| `--quality <quality>` | HLS quality: best, worst, 1080, 720, or an exact BANDWIDTH. Default is best |
| `--audio-track <name>` | HLS external audio track name, language, or groupId:name; use none to disable |
| `--subtitle <name>` | HLS subtitle track: default, a track name, language, or groupId:name |
| `--embed-subtitle` | Embed subtitles into MP4; otherwise save a sibling WebVTT file |
| `--live` | Continuously record HLS live streams to fragmented MP4 (requires ffmpeg) |
| `--live-duration <seconds>` | Live recording duration in seconds; 0 records until stopped or the stream ends |
| `--series <name>` | Series name used for library grouping; episode numbers increment for batch downloads |
| `--season <number>` | Season number; defaults to 1 |
| `--episode <number>` | Starting episode number; defaults to 1 |
| `--episode-title <title>` | Episode title used by naming templates and NFO metadata |
| `--name-template <template>` | Library naming template supporting {series}, {season:02}, {episode:02}, {title}, {year}, {author} |
| `--nfo` | Generate a sibling Kodi NFO metadata file after a successful download |
| `--plot <text>` | Plot written to NFO metadata |
| `--year <year>` | Release year written to NFO metadata |
| `--cover <url>` | Cover URL written to NFO metadata |
| `--author <name>` | Author or creator written to NFO metadata |
| `-F, --force` | Enable force execution mode. Whether to continue downloading and generating when file already exists |
| `--max-failed-ratio <ratio>` | Failed segment ratio allowed for partial merge (0-1). Default 0 requires all segments |
| `--no-progress` | Whether not to print progress information |
| `-p, --play` | Whether to play while downloading |
| `-C, --cache-dir <dirpath>` | Temporary file save directory. Default is cache |
| `--no-del-cache` | Whether to delete temporary files after successful download. Default is true. Saving temporary files can identify cache when re-downloading |
| `--no-convert` | After successful download, whether not to merge and convert to mp4 file. Default is true. |
| `--ytdlp-path <path>` | yt-dlp executable path for unknown platforms and parser fallback. Defaults to system PATH |
| `--bilibili-pages <pages>` | Bilibili page selection: all or a range such as 1,3-5. Defaults to the URL p parameter or the first page |
| `--download-backend <backend>` | Regular file download backend: builtin or aria2. Defaults to builtin |
| `--aria2-rpc-url <url>` | aria2 JSON-RPC URL. Defaults to http://127.0.0.1:6800/jsonrpc |
| `--aria2-secret <secret>` | aria2 RPC secret matching the rpc-secret setting |
| `--parser-plugin <paths...>` | Load external video parser plugins from local module paths or npm package names, separated by spaces |
| `-I, --ignore-segments <time-segments>` | Ignore video segments, use - to separate start and end time points, multiple separated by commas. Example: 0-10,20-30 |
| `--lang <lang>` | Specify language. Options: zh-CN, en |
| `-P, --port <port>` (server) | Specify web service port. Default is 6600 |
| `-t, --token <token>` (server) | Specify web service password (authorization header). Default is empty |
| `-u,--url <api...>` (search) | Video search API address (m3u8 collection site standard API) |
| `-d, --apidir <dirpath>` (search) | Specify the directory or specific path where custom video search API is located |

### Quick examples

```bash
# Basic download
m3u8dl https://example.com/video.m3u8 -f "My Video" -S ./downloads

# 抖音/皮皮虾/微博/B站 sharing link
# parser and download video
m3u8dl "https://v.douyin.com/xxxxx/" --type parser
# parser and print info
m3u8dl info "https://h5.pipix.com/xxxxx"
# Bilibili BV id / b23.tv short link (DASH audio+video merged into mp4)
m3u8dl "https://www.bilibili.com/video/BV1x411c7mD" --type parser

# With name: "name|url"
m3u8dl "Episode 1|https://example.com/ep1.m3u8"

# Batch: file with one "filename$url" per line
m3u8dl series-list.txt -f "Series Name"

# Extract m3u8 from web page
m3u8dl "https://example.com/play/123" --type web
```

## WebUI

```bash
m3u8dl server [-P <port>] [-t <token>]
# Optional env vars for customization: DS_PORT, DS_SECRET, DS_SAVE_DIR, DS_CACHE_DIR, DS_CACHE_RETENTION_DAYS, DS_FFMPEG_PATH, DS_FFMPEG_MIRROR_PREFIX, DS_DEBUG, DS_LIMTE_FILE_ACCESS, DS_PROXY_*, DS_DOWNLOAD_BACKEND, DS_ARIA2_RPC_URL, DS_ARIA2_SECRET, DS_YTDLP_PATH, YTDLP_PATH, DS_NOTIFY_TYPE, DS_NOTIFY_EVENTS, DS_NOTIFY_WEBHOOK_URL, DS_NOTIFY_BARK_URL, DS_NOTIFY_TELEGRAM_TOKEN, DS_NOTIFY_TELEGRAM_CHAT_ID, DS_NOTIFY_FEISHU_URL, DS_NOTIFY_WECOM_URL, M3U8DL_PARSER_PLUGINS
```
Open http://localhost:6600 to manage tasks in browser.

## Security Considerations

> ⚠️ **Important Security Notice**

- **Version Pinning**: This skill uses pinned version `@1.9.0` to prevent execution of different code on each run
- **Code Review**: Inspect the package via `npm view @lzwme/m3u8-dl@1.9.0` or [GitHub](https://github.com/lzwme/m3u8-dl) before execution
- **Sandbox Environment**: Run download tasks in an isolated environment with restricted filesystem permissions
- **ffmpeg Installation**: Ensure ffmpeg is installed from official or trusted sources only
- **Sensitive Variables**: `DS_SECRET` is sensitive - configure carefully to protect WebUI access
- **Legal Compliance**: Ensure downloads comply with local laws and source site terms of service

## Node API

```ts
import { m3u8Download, fileDownload, getM3u8Urls, m3u8BatchDownload, VideoParser } from '@lzwme/m3u8-dl';

// Download m3u8/mp4
await m3u8Download(url, { filename: 'video', saveDir: './downloads' });

// Download a plain file (mp4/mp3)
await fileDownload(url, { saveDir: './downloads' });

// Sniff m3u8 urls from a web page
const urls = await getM3u8Urls({ url: 'https://example.com/play/123' });

// Parse 抖音/皮皮虾/微博/B站 (static methods)
const info = await VideoParser.parse('https://v.douyin.com/xxxxx/');

// Download the parsed video (takes the original url, not the parse result)
await VideoParser.download('https://v.douyin.com/xxxxx/', { saveDir: './downloads' });

// Expand one url into several sources (bilibili multi-P, ...)
const sources = await VideoParser.expand('https://www.bilibili.com/video/BV1x411c7mD', {}, '1,3-5');

// Load external parser plugins (local path or npm package); M3U8DL_PARSER_PLUGINS works too
await VideoParser.loadPlugins(['./my-parser.js']);

// Batch download
await m3u8BatchDownload(['name1$url1', 'name2$url2'], { saveDir: './downloads' });
```

## Scenario guide

| Scenario | CLI | Node API |
|----------|-----|----------|
| m3u8/mp4 URL | `m3u8dl <url>` | `m3u8Download(url)` |
| 抖音/皮皮虾/微博/B站 | `--type parser` or `info <url>` | `VideoParser.parse()` |
| Web page with m3u8 | `--type web` | `getM3u8Urls()` |
| Batch download | `"name\|url"` or file | `m3u8BatchDownload()` |
| mp4 conversion | Requires ffmpeg | Set `ffmpegPath` |

## LINKS

- source: https://github.com/lzwme/m3u8-dl/tree/main/packages/ai-agent/skills/m3u8-media-downloader
