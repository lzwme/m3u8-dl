# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

## [1.14.0](https://github.com/lzwme/m3u8-dl/compare/v1.13.0...v1.14.0) (2026-12-17)


### Features

* **download:** 支持 aria2 RPC 普通文件下载后端 ([10ca84c](https://github.com/lzwme/m3u8-dl/commit/10ca84c8d92731a3c07720da1891aedffeecde81))
* **download:** 支持 HLS 清晰度与外挂音轨选择 ([9f7e440](https://github.com/lzwme/m3u8-dl/commit/9f7e440ae765b33ed34c1f6d8a9d9df08426fe00))
* **download:** 支持 HLS 直播录制与手动停止 ([dee3067](https://github.com/lzwme/m3u8-dl/commit/dee3067173fc5d8bf037aaaee48a64f9e99be416))
* **download:** 支持 HLS 字幕下载与内嵌 ([47e37c6](https://github.com/lzwme/m3u8-dl/commit/47e37c6492b136ac858923b35773f5fd5598ef15))
* **download:** 支持全链路平均下载限速 ([58bd972](https://github.com/lzwme/m3u8-dl/commit/58bd9723dedb9fa422cfcf4045cdff81c9ddd630))
* **ffmpeg:** 版本查询并发请求镜像并统一镜像前缀 ([05411be](https://github.com/lzwme/m3u8-dl/commit/05411beb3a5ca3572c447d51741f6d4f9af83695))
* **library:** 支持剧集归集命名模板与 NFO 元数据 ([1962c6e](https://github.com/lzwme/m3u8-dl/commit/1962c6e11bcced76e4c723a701e050276006cd7d))
* **parser:** 完善 yt-dlp 兜底解析并更新 Docker 与文档 ([c07acf5](https://github.com/lzwme/m3u8-dl/commit/c07acf56fb18d1f14ffd682de710a33536d63359))
* **parser:** 支持 B 站 UP 主空间投稿列表批量下载 ([b11da82](https://github.com/lzwme/m3u8-dl/commit/b11da822033e9eea89b5268f53f05591b5d45f7b))
* **parser:** 支持 B 站分 P 与账号列表批量下载 ([b397038](https://github.com/lzwme/m3u8-dl/commit/b39703898a3f5c11054c2d0cb5bf0d9614b53924))
* **parser:** 支持 yt-dlp 通用兜底解析 ([0d45048](https://github.com/lzwme/m3u8-dl/commit/0d4504846ec42ff4ec654ccde58c7ddf510bde40))
* **parser:** 支持过期直链自动回源刷新 ([a89220e](https://github.com/lzwme/m3u8-dl/commit/a89220e804fe4a66ba7e22108ba1ef5a912af690))
* **parser:** 支持外部解析器插件机制 ([196f68c](https://github.com/lzwme/m3u8-dl/commit/196f68cf9583a8750a442a3898a6f0872f7f9213))
* **server:** 支持播放页订阅与定时追更 ([91aade7](https://github.com/lzwme/m3u8-dl/commit/91aade7b21cfc6f60f1cfa67e2fa0897740b7dd9))
* **server:** 支持磁盘用量统计与过期缓存清理 ([cfbfd56](https://github.com/lzwme/m3u8-dl/commit/cfbfd5633133730c5ead815e794887109805d973))
* **server:** 支持任务终态多渠道通知 ([c8bcf6e](https://github.com/lzwme/m3u8-dl/commit/c8bcf6eef04f36c4ff3803e92e6e995045410657))
* URL 输入解析兼容全角竖线分隔符 ([ed46b1d](https://github.com/lzwme/m3u8-dl/commit/ed46b1dadc3d3dc02fb3f81f63276b6c0fee78db))
* **webui:** 配置页分组与侧栏隐藏、通知渠道扩展 ([1b41a9b](https://github.com/lzwme/m3u8-dl/commit/1b41a9be6405c8230f8e0a75716903ac6bf2a22a))
* **webui:** 支持 PWA 与移动端二维码访问 ([ff1f45f](https://github.com/lzwme/m3u8-dl/commit/ff1f45f58c3a80f8b7a9ed14a1d21b4ce5ef90f3))
* **webui:** 支持采集站搜索与选集下载 ([5585b7e](https://github.com/lzwme/m3u8-dl/commit/5585b7ef19bb6fb5b863b532cd210002b0acabc3))


### Bug Fixes

* **download:** 可选步骤失败降级为告警，不再把已成功的下载判为失败 ([07e28ca](https://github.com/lzwme/m3u8-dl/commit/07e28ca38175de08b3225de816b2b824af052bcd))
* **download:** 修复 file 类型下载缺扩展名及重命名失败 ([0b7ba25](https://github.com/lzwme/m3u8-dl/commit/0b7ba253ebdacd51df701a58e2805e5405b2754b))
* **i18n:** 修复链接格式帮助中竖线被 vue-i18n 解析为复数分隔符 ([262dc05](https://github.com/lzwme/m3u8-dl/commit/262dc053612b89fed08606ca7f482458a58dabcb))
* **i18n:** 修复其余文案中竖线与花括号被 vue-i18n 解析的问题 ([71c38d5](https://github.com/lzwme/m3u8-dl/commit/71c38d53d8fae2eaf87ded210e8005dcf26671d1))
* **webui:** PWA 安装提示需安全上下文，并为前端接入 vue-tsc 类型检查 ([3276cb9](https://github.com/lzwme/m3u8-dl/commit/3276cb912bb41b659f708a80635aca2cbba10e80))

## [1.13.0](https://github.com/lzwme/m3u8-dl/compare/v1.12.1...v1.13.0) (2026-12-08)


### Features

* **download:** 增加分片失败率阈值，默认不合并缺片视频 ([d145b44](https://github.com/lzwme/m3u8-dl/commit/d145b44a322f9af084d0ea7dbee27c90c74dcec7))
* ffmpeg 改为按需下载并支持自定义加速前缀 ([d79a572](https://github.com/lzwme/m3u8-dl/commit/d79a572363a6b18091dfa72a3c3183dc3f5c8017))
* ffmpeg 下载支持断点续传并按源地址隔离缓存 ([02e2293](https://github.com/lzwme/m3u8-dl/commit/02e22930395e5f9bd814c6de2d63d3f5569103e6))


### Bug Fixes

* 批量下载读取 txt 时忽略 # 开头的注释行 ([3e1c46e](https://github.com/lzwme/m3u8-dl/commit/3e1c46e07bbada7573ed928045e1f6a032a1aac3))
* 修复 v1.12.1 以来审查发现的规范与队列恢复问题 ([610ee87](https://github.com/lzwme/m3u8-dl/commit/610ee8717c961a0b44449cf36753f15804c3340a))
* 修复文件名含点号后缀(如 `.导学课`)时漏补 mp4 扩展名导致 ffmpeg 转换失败 ([91925bc](https://github.com/lzwme/m3u8-dl/commit/91925bc25558e16a699cd895f07ba369458827fc))
* **ffmpeg:** 下载前解析实际可用路径并缓存探测结果 ([4e018fb](https://github.com/lzwme/m3u8-dl/commit/4e018fb10d461dcb0529bf1c43e88727a9fdc5ad))
* **frontend:** 消除操作按钮歧义并为清空队列增加二次确认 ([8820a57](https://github.com/lzwme/m3u8-dl/commit/8820a57f1e2c5844d25acf1b0040d148f7058f74))
* **server:** 补全队列落盘并合并高频写入（issue [#47](https://github.com/lzwme/m3u8-dl/issues/47)） ([37b3f87](https://github.com/lzwme/m3u8-dl/commit/37b3f87a45d544a89877b70376ac8dd1c6351fed))
* txt 批量下载中命名行仅在指定 --filename 时添加前缀 ([c4b4d88](https://github.com/lzwme/m3u8-dl/commit/c4b4d880228c13f2800c61b6892fd05f4ea5ab51))

### [1.12.1](https://github.com/lzwme/m3u8-dl/compare/v1.12.0...v1.12.1) (2026-11-23)


### Bug Fixes

* **batch-download:** 修复批量下载时 workPoll 未赋值导致的 TypeError ([a6c6dc8](https://github.com/lzwme/m3u8-dl/commit/a6c6dc800bc5d497effb4c6d9c805966cebb5db8))
* **batch-download:** 修复预下载失效、--no-convert 误判失败与异常悬挂 ([acaf96f](https://github.com/lzwme/m3u8-dl/commit/acaf96fc2cd2eb50bb1cd95a80f64637f4587318))
* **download:** 修复播放列表复用、预下载被终止与错误信息丢失 ([7cc62dd](https://github.com/lzwme/m3u8-dl/commit/7cc62dd1ab1556eac818035c5faace8d1a6653b4))
* **download:** 修复分片重试失效、速度计算越界崩溃等下载链路问题 ([d848792](https://github.com/lzwme/m3u8-dl/commit/d8487921fa2012f2865812cf2e7bbe932122070e))
* **server:** 重命名后同步 dlOptions.filename 并移除硬编码中文提示 ([eee04f3](https://github.com/lzwme/m3u8-dl/commit/eee04f36bd01ebc218c1c086c088bec5d6ce2f8b))

## [1.12.0](https://github.com/lzwme/m3u8-dl/compare/v1.11.0...v1.12.0) (2026-11-16)


### Features

* 支持保存并复用自定义请求头 ([#43](https://github.com/lzwme/m3u8-dl/issues/43)) ([666a509](https://github.com/lzwme/m3u8-dl/commit/666a509c68ff880c0724c1603d7ab3c9b9042e74))


### Bug Fixes

* 任务请求头支持清空并不再与默认请求头合并 ([292f7ad](https://github.com/lzwme/m3u8-dl/commit/292f7ad1a2924d99310aa3e03c150ca2179c1c61))
* **app:** 修复内置服务启动竞态导致桌面端窗口白屏 ([06fc049](https://github.com/lzwme/m3u8-dl/commit/06fc0493061b6c8ffd6458ab6d6b5730e753d908))

## [1.11.0](https://github.com/lzwme/m3u8-dl/compare/v1.10.0...v1.11.0) (2026-11-13)


### Features

* 支持哔哩哔哩视频解析与 DASH 双流合并下载 ([4ebfae6](https://github.com/lzwme/m3u8-dl/commit/4ebfae6abda8f56e08f1c4e1561ae6c08ced519b))
* **m3u8-capture:** 改进页面标题解析，支持《作品名》提取 ([863ecb4](https://github.com/lzwme/m3u8-dl/commit/863ecb45c5d288d028c08c42361a980a612bcb14))


### Bug Fixes

* 修复 DASH 合并时未创建保存目录导致输出失败 ([35814e2](https://github.com/lzwme/m3u8-dl/commit/35814e230811ae0a3075d5bff4f139c214dbad4e))
* 修复 global-agent v4 类型导入断裂导致的编译失败 ([2ed02eb](https://github.com/lzwme/m3u8-dl/commit/2ed02eb85bddad9cd8d7005be8a8a1d0d5375e85))
* 修复重定向解析与未捕获异常导致的进程崩溃 ([3941f27](https://github.com/lzwme/m3u8-dl/commit/3941f27e91877265f597b239d12bb343904636be))
* **m3u8-capture:** 修复预览按钮跳转时标题为空的问题 ([632bed1](https://github.com/lzwme/m3u8-dl/commit/632bed18d0d22782f411885a1468102ecf347b65))

## [1.10.0](https://github.com/lzwme/m3u8-dl/compare/v1.9.2...v1.10.0) (2026-09-04)


### Features

* 新增容器识别与可扩展合并器架构，支持 fMP4/TS 自动选择合并策略；解析并下载 EXT-X-MAP 初始化段 (close [#40](https://github.com/lzwme/m3u8-dl/issues/40)) ([80f1fa3](https://github.com/lzwme/m3u8-dl/commit/80f1fa32474e3fad30f8d98b52dc2cc20ce9b205))


### Bug Fixes

* **app:** 设置可执行文件名为 m3u8-dl; 显式添加 fast-glob 等依赖 ([d37dd1f](https://github.com/lzwme/m3u8-dl/commit/d37dd1f9dfcf3ca24a545f5fcc1825dd612c1680))

### [1.9.2](https://github.com/lzwme/m3u8-dl/compare/v1.9.1...v1.9.2) (2026-07-20)


### Bug Fixes

* 更新与批量下载容错及性能优化，修复新建任务不在下载列表显示的问题 (close [#34](https://github.com/lzwme/m3u8-dl/issues/34)) ([d50e2a1](https://github.com/lzwme/m3u8-dl/commit/d50e2a12e048f053c982dafebe35cbfbaef537d5))

### [1.9.1](https://github.com/lzwme/m3u8-dl/compare/v1.9.0...v1.9.1) (2026-03-24)


### Features

* 视频详情添加缓存目录展示和打开缓存目录功能 (close [#32](https://github.com/lzwme/m3u8-dl/issues/32)) ([854adc8](https://github.com/lzwme/m3u8-dl/commit/854adc8cec6b5717b84d1ac6183a6bc716b6a33e))


### Bug Fixes

* 修复 README 中 Docker 镜像名称错误 (m3u8dl-dl -> m3u8-dl) ([2ebcaf6](https://github.com/lzwme/m3u8-dl/commit/2ebcaf697c309b5a7aab738a9281f60f2a5f325b))
* 修复首次打开页面时 WebSocket 误显示 Connection lost 提示的问题 ([842b531](https://github.com/lzwme/m3u8-dl/commit/842b53157f48f61a4705378d59673f610ef25e7d))

## [1.9.0](https://github.com/lzwme/m3u8-dl/compare/v1.8.0...v1.9.0) (2026-03-03)


### Features

* 新增 m3u8-downloader skill ([45e70ea](https://github.com/lzwme/m3u8-dl/commit/45e70eaebe901fde6758224533572becef614618))


### Bug Fixes

* 修复 ariang 路由错误的问题 (close [#26](https://github.com/lzwme/m3u8-dl/issues/26)) ([cf65a37](https://github.com/lzwme/m3u8-dl/commit/cf65a379930d2647af15521d5be0ff1137e76d27))
* 修复新建下载首次打开时保存位置没有显示默认值的问题 (close [#27](https://github.com/lzwme/m3u8-dl/issues/27)) ([8fb513a](https://github.com/lzwme/m3u8-dl/commit/8fb513a5d077d7f1eb6b46b674c944530118d624))

## [1.8.0](https://github.com/lzwme/m3u8-dl/compare/v1.7.0...v1.8.0) (2026-01-19)


### Features

* 新增自定义代理设置支持 ([e872759](https://github.com/lzwme/m3u8-dl/commit/e872759a287e730e80671228a3576b161f9fb212))
* add browser compatibility configuration and enhance frontend styling; update dependencies and improve performance in various components ([c9968ab](https://github.com/lzwme/m3u8-dl/commit/c9968abde63fdef56e6c05602b61fbfff9d527e7))
* add Collapse component for expandable sections in NewDownloadDialog; enhance UI with improved styling and layout; update localization for new features ([b4282ac](https://github.com/lzwme/m3u8-dl/commit/b4282ac194e2c30f6640a981330980616b9487f3))
* **download-server:** implement filename renaming for existing local videos to prevent conflicts([#21](https://github.com/lzwme/m3u8-dl/issues/21)) ([a4b0e0d](https://github.com/lzwme/m3u8-dl/commit/a4b0e0d2b6ad6e6161b1ddd8178f0c8e07484bed))
* **m3u8-capture:** add support for capturing request headers; update settings UI and storage management for enhanced user experience ([ab8f3d8](https://github.com/lzwme/m3u8-dl/commit/ab8f3d8bd47ebb68e6233d61b2c7aa30e1683ba9))
* **m3u8-capture:** enhance download task options with headers support; update related components for improved media link handling ([7134979](https://github.com/lzwme/m3u8-dl/commit/713497950a9819d04fbeb942afb6b7731c88fd06))


### Bug Fixes

* 修复删除任务时视频文件可能未删除的问题 ([#24](https://github.com/lzwme/m3u8-dl/issues/24)) ([cf6f2ff](https://github.com/lzwme/m3u8-dl/commit/cf6f2ff8ed7df823e7225562ea5193b30408ac03))
* enhance header parsing in formatHeaders utility to support multiple key-value pairs in a single string ([6df2cf2](https://github.com/lzwme/m3u8-dl/commit/6df2cf2a8cb824a01550140e3b4947ada3c43a71))
* **m3u8-capture:** refactor iframe mode checks to use boolean value; improve header handling in UI components ([4141182](https://github.com/lzwme/m3u8-dl/commit/41411824d84f1c9a1360736d50551205c585d161))

## [1.7.0](https://github.com/lzwme/m3u8-dl/compare/v1.6.0...v1.7.0) (2025-11-19)


### Features

* add favorites functionality to CompletedList and VideoPlayer components ([99cb2ba](https://github.com/lzwme/m3u8-dl/commit/99cb2ba11d15b9076ab788d46389411cf3c08503))
* add m3u8-dl portal with Vue 3, TypeScript, and Tailwind CSS; implement multi-language support, system detection for downloads, and SEO enhancements ([4201831](https://github.com/lzwme/m3u8-dl/commit/42018316bd5f5343b3fed88f8188d528859a9483))
* implement auto-start download feature in m3u8 capture; enhance UI for settings and pagination in CompletedList component; update i18n for new UI elements ([86d1800](https://github.com/lzwme/m3u8-dl/commit/86d1800da80af4faf26d9472cecbf33de21682da))
* implement file renaming functionality in CompletedList and VideoPlayer components; add RenameDialog for user interaction and update i18n support for rename actions ([b07eaee](https://github.com/lzwme/m3u8-dl/commit/b07eaeecba713e1f6b53c0c1d19f8626ebf13ac0))
* **m3u8-capture:** implement title replacement rules and auto-close WebUI feature; enhance settings UI for better user experience ([505b8d2](https://github.com/lzwme/m3u8-dl/commit/505b8d2c775355dd68efba91f847a20bc054670c))


### Bug Fixes

* **m3u8-capture:** update media link handling to exclude specific URLs and enhance settings UI with improved element access ([3f06d2c](https://github.com/lzwme/m3u8-dl/commit/3f06d2c71be064baef4696de93db37177499af2e))
* update for docker-deploy.yml ([f3a8845](https://github.com/lzwme/m3u8-dl/commit/f3a8845da21e01f28f9dcc0efe45e4f23ee72166))
* update platforms in docker-deploy.yml ([8759ca6](https://github.com/lzwme/m3u8-dl/commit/8759ca6e762760553f69fc8598a6463db76b27c2))

## [1.6.0](https://github.com/lzwme/m3u8-dl/compare/v1.6.0-0...v1.6.0) (2025-11-14)


### Features

* add browser script for automatic video link capture and enhance README with installation instructions ([a6d20ae](https://github.com/lzwme/m3u8-dl/commit/a6d20ae2d6ded9bae3b69c0a21974a1c45a0f922))
* enhance development experience and add version check functionality ([d8a39fa](https://github.com/lzwme/m3u8-dl/commit/d8a39fa07cec115b8c5657d5a3b5ba68d7f8553b))
* enhance TypeScript configuration with strict mode and consistent casing; refactor m3u8 capture script for improved media link handling and UI updates ([e7d807f](https://github.com/lzwme/m3u8-dl/commit/e7d807fb9b8f5f051794d9ed2e80558b9d69dbe9))
* update package dependencies, enhance README, and improve language support for i18n ([ba7fc33](https://github.com/lzwme/m3u8-dl/commit/ba7fc33251d949c4828cb228dfcf1642181de433))

## [1.6.0-0](https://github.com/lzwme/m3u8-dl/compare/v1.5.0...v1.6.0-0) (2025-11-10)


### Features

* add completed tasks page with sorting and search functionality ([4fc51d2](https://github.com/lzwme/m3u8-dl/commit/4fc51d20cb5d732a0c41664ca61849169053a50b))
* add fullscreen video player with playlist ([efd3cef](https://github.com/lzwme/m3u8-dl/commit/efd3cefb78ad414379a96da439909a2e7f5e3c99))
* add support for END-60 format in ignoreSegments ([892a8c9](https://github.com/lzwme/m3u8-dl/commit/892a8c990a48cd3794eba6bf9688d7b8d037675d))
* add web browser module and improve download dialog ([57aa26e](https://github.com/lzwme/m3u8-dl/commit/57aa26ebb6a707c081fdda792e76d34980065dee))

## [1.5.0](https://github.com/lzwme/m3u8-dl/compare/v1.4.3...v1.5.0) (2025-11-07)


### Features

* **ffmpeg:** add option to use built-in ffmpeg-static ([e387da1](https://github.com/lzwme/m3u8-dl/commit/e387da121d38a6c22c1f9c7c7405ff8cfc1e731a))
* **ffmpeg:** change option to use global ffmpeg instead of built-in ([f2151af](https://github.com/lzwme/m3u8-dl/commit/f2151afbfb7a91453b6d165c3bf232dd9b1f14e1))

### [1.4.3](https://github.com/lzwme/m3u8-dl/compare/v1.4.2...v1.4.3) (2025-08-29)


### Bug Fixes

* 修复 Safari 上边看边播异常的问题 ([598e288](https://github.com/lzwme/m3u8-dl/commit/598e288a01e25443cd26f522514cd9350e89a767))
* **ui:** 页面中创建 WebSocket 时，https 协议访问时应使用 wss ([9f2f464](https://github.com/lzwme/m3u8-dl/commit/9f2f464a54879c3042a49922e600cef6ed32944b))

### [1.4.2](https://github.com/lzwme/m3u8-dl/compare/v1.4.1...v1.4.2) (2025-07-20)

### [1.4.1](https://github.com/lzwme/m3u8-dl/compare/v1.4.0...v1.4.1) (2025-07-09)


### Bug Fixes

* localplay api 参数增加encode处理 ([912dfa9](https://github.com/lzwme/m3u8-dl/commit/912dfa90699b0767285a7ebed42f3e0e7883ac88))
* **server:** 修复页面下载填入的headers不生效问题；从页面提取m3u8地址支持读取headers设置 ([2cf0427](https://github.com/lzwme/m3u8-dl/commit/2cf04278df85160e8a372b5d1953ffa997dc2986))

## [1.4.0](https://github.com/lzwme/m3u8-dl/compare/v1.3.1...v1.4.0) (2025-06-27)


### Features

* 新增getM3u8Urls方法，支持从网站播放页提取地址 ([211ee36](https://github.com/lzwme/m3u8-dl/commit/211ee36cd908393fe670e079ede2084dff80885a))

### [1.3.1](https://github.com/lzwme/m3u8-dl/compare/v1.3.0...v1.3.1) (2025-06-19)


### Bug Fixes

* 修复视频播放失败的问题；DLServer 增加 limitFileAccess 参数，支持配置 localplay 是否允许访问外部目录文件 ([b195b3f](https://github.com/lzwme/m3u8-dl/commit/b195b3f81960d498635d0b390ac0d03a2d424881))

## [1.3.0](https://github.com/lzwme/m3u8-dl/compare/v1.2.2...v1.3.0) (2025-06-15)


### Features

* 新增 ignoreSegments 参数，支持忽略下载指定的视频时间片段 (close [#7](https://github.com/lzwme/m3u8-dl/issues/7)) ([324698f](https://github.com/lzwme/m3u8-dl/commit/324698ff2d687620a501102bd0968c0c2d586790))
* 支持 Electron 打包为 PC 安装客户端 ([456b285](https://github.com/lzwme/m3u8-dl/commit/456b2859ad59ea50bcb4906ccf3757b55e1a3694))

### [1.2.2](https://github.com/lzwme/m3u8-dl/compare/v1.2.1...v1.2.2) (2025-06-10)

### [1.2.1](https://github.com/lzwme/m3u8-dl/compare/v1.2.0...v1.2.1) (2025-06-02)

## [1.2.0](https://github.com/lzwme/m3u8-dl/compare/v1.1.3...v1.2.0) (2025-05-20)


### Features

* 支持 mp4、mkv 等格式文件下载 ([a5ce1e6](https://github.com/lzwme/m3u8-dl/commit/a5ce1e6c3b71802a518c90f95a1bc5d209f060f3))

### [1.1.3](https://github.com/lzwme/m3u8-dl/compare/v1.1.2...v1.1.3) (2025-05-18)


### Bug Fixes

* 修复web界面删除视频后列表不会立即更新的问题 ([a9d6c50](https://github.com/lzwme/m3u8-dl/commit/a9d6c509f2476a25d325a4f213706ea7c428e3b6))

### [1.1.2](https://github.com/lzwme/m3u8-dl/compare/v1.1.1...v1.1.2) (2025-05-18)

### [1.1.1](https://github.com/lzwme/m3u8-dl/compare/v1.1.0...v1.1.1) (2025-05-17)


### Bug Fixes

* 修复页面进度不更新的问题 ([ba57a7d](https://github.com/lzwme/m3u8-dl/commit/ba57a7d69877b79217e2291db2fdfca3b965e890))

## [1.1.0](https://github.com/lzwme/m3u8-dl/compare/v1.0.0...v1.1.0) (2025-05-17)


### Features

* 新增 video-parser 模块，支持抖音、微博视频分享地址解析 ([5f7a9fe](https://github.com/lzwme/m3u8-dl/commit/5f7a9febd850021c37b28627478fd003811e20a3))
* **server:** 支持设置访问密码(token) ([574a9f8](https://github.com/lzwme/m3u8-dl/commit/574a9f80b3403a7f9e1fd8c67b4021a8a5f2e6b3))

## [1.0.0](https://github.com/lzwme/m3u8-dl/compare/v0.0.10...v1.0.0) (2025-05-10)


### Features

* 新增 docker 构建脚本，支持 docker 部署 ([3dd7916](https://github.com/lzwme/m3u8-dl/commit/3dd79166f91120c91e35d56a63831b23dec4c352))
* 新增 server 和 webui，支持在浏览器中管理下载 ([f704da2](https://github.com/lzwme/m3u8-dl/commit/f704da2d5b738fad477b0bc7a8d4893143eada9b))

### [0.0.10](https://github.com/lzwme/m3u8-dl/compare/v0.0.9...v0.0.10) (2025-05-06)


### Bug Fixes

* 修复合并为大文件 ts 时内存不足导致失败的问题 (close [#5](https://github.com/lzwme/m3u8-dl/issues/5)) ([2fab6a6](https://github.com/lzwme/m3u8-dl/commit/2fab6a6c318fb2daf2d6d809d9b88fcc5d454903))

### [0.0.9](https://github.com/lzwme/m3u8-dl/compare/v0.0.8...v0.0.9) (2024-07-29)


### Bug Fixes

* 修复存在 iv 配置时 AES 解密失败的问题 ([56780eb](https://github.com/lzwme/m3u8-dl/commit/56780eb095b432aa83ffa739bdd00465352dedf3))

### [0.0.8](https://github.com/lzwme/m3u8-dl/compare/v0.0.7...v0.0.8) (2024-04-20)


### Features

* add headers to ffmpeg cmd ([21a9cf4](https://github.com/lzwme/m3u8-dl/commit/21a9cf49cba9c6cd19ce3f7a33169aa00cf7fd8b))


### Bug Fixes

* update -absf ffmpeg argument to -bsf:a ([944ad65](https://github.com/lzwme/m3u8-dl/commit/944ad6520bf2da6a5f4fda4dec7efcd33cc856be))

### [0.0.7](https://github.com/lzwme/m3u8-dl/compare/v0.0.6...v0.0.7) (2024-02-23)


### Bug Fixes

* 更新默认远程配置加载URL ([b39deb4](https://github.com/lzwme/m3u8-dl/commit/b39deb412fc7ab0de72d0e1ee655bd34146ea4ef))
* 修复文件名包含空格时转换为mp4失败的问题 ([a3728ed](https://github.com/lzwme/m3u8-dl/commit/a3728ed902f4eb04145a3295bca5c4bd4d29b2f6))
* 修复下载结束不会自动退出的问题 ([1acc9ea](https://github.com/lzwme/m3u8-dl/commit/1acc9ea1714d62488e2a4df987252d1cda26decc))

### [0.0.6](https://github.com/lzwme/m3u8-dl/compare/v0.0.5...v0.0.6) (2023-08-16)


### Bug Fixes

* 修复获取播放地址分隔符为空时会报错的问题 ([e99bfa8](https://github.com/lzwme/m3u8-dl/commit/e99bfa8b9767e7a68b489b5e456bf884d7d73436))

### [0.0.5](https://github.com/lzwme/m3u8-dl/compare/v0.0.4...v0.0.5) (2023-07-06)


### Features

* 视频搜索增强缓存能力，支持缓存并继续最近一次未完成的下载 ([52a8ca3](https://github.com/lzwme/m3u8-dl/commit/52a8ca35d0dac7c1980268cfe96996b1814b1ebc))

### [0.0.4](https://github.com/lzwme/m3u8-dl/compare/v0.0.3...v0.0.4) (2023-05-18)


### Bug Fixes

* 修复windows下ffmpeg合成mp4失败的问题 ([fefd97c](https://github.com/lzwme/m3u8-dl/commit/fefd97caf5bc6d52038e5bebdb8ebe5e67bb11a5))
* preDownLoad 预下载增加异常处理 ([88cd3c7](https://github.com/lzwme/m3u8-dl/commit/88cd3c722c8910d5b9f2e1887866b75183f57b7c))

### [0.0.3](https://github.com/lzwme/m3u8-dl/compare/v0.0.2...v0.0.3) (2023-05-03)


### Features

* 新增 VideoSearch 视频搜索类型 ([6dc4592](https://github.com/lzwme/m3u8-dl/commit/6dc4592bbf87bc20a252ddf48abda1df848d18f3))

### [0.0.2](https://github.com/lzwme/m3u8-dl/compare/v0.0.1...v0.0.2) (2023-02-05)


### Features

* 新增 play 参数，支持边下边播模式 ([a61860a](https://github.com/lzwme/m3u8-dl/commit/a61860ab8819ad5ccd75a79770e99fbd68569e9a))

### 0.0.1 (2023-01-27)
