# M3U8 Capture UserScript

这是一个使用 TypeScript 编写的油猴用户脚本，用于自动抓取网页中的媒体链接，并一键发送到 m3u8-dl WebUI 下载或在线预览。

## 项目结构

```
packages/m3u8-capture/
├── src/
│   ├── main.ts          # 主入口（初始化拦截器、监听、定时扫描与 UI）
│   ├── config.ts        # 存储键名与默认配置
│   ├── storage.ts       # GM 存储读写封装
│   ├── types.ts         # 类型定义
│   ├── global.d.ts      # 全局类型声明（Swal 等）
│   ├── utils.ts         # 工具函数（URL 解析、标题替换、HTML 转义等）
│   ├── title.ts         # 页面标题解析（书名号、h1/og:title、剧集信息）
│   ├── media.ts         # 媒体链接收集、去重与类型识别
│   ├── hooks.ts         # XHR/fetch/Performance 网络拦截与页面扫描
│   ├── cookies.ts       # GM_cookie 兼容读取（可含 HttpOnly）与 document.cookie 降级
│   ├── account.ts       # 站点识别与登录态导入 WebUI 账号库
│   ├── swal.ts          # SweetAlert2 集成
│   └── ui.ts            # 面板、设置与交互逻辑
├── package.json         # version 即用户脚本 @version
├── tsconfig.json
└── vite.config.ts       # 构建配置与用户脚本头部
```

## 开发

```bash
# 在仓库根目录安装依赖
pnpm install

# 开发模式（监听文件变化）
pnpm -F @lzwme/m3u8-capture dev

# 构建
pnpm build:capture
```

构建产物输出到仓库根目录的 `client/m3u8-capture.user.js`，修改源码或 `package.json` 的版本号后需要重新构建并提交产物。

## 行为说明

- 脚本在 `document-start` 注入，尽早拦截 XHR / fetch 请求，并用 PerformanceObserver 补扫资源条目。
- 相对路径的媒体地址按当前页面地址解析为绝对 URL 后再收集去重。
- 在 iframe 中抓取的链接会通过 `postMessage` 发送给顶层窗口统一展示。
- 下载方式可在设置中切换：**跳转 WebUI**（默认，打开新建下载弹窗）或 **POST 直传**（`GM_xmlhttpRequest` 静默提交 `/api/download`，展示逐项结果与失败重试）。
- 两种方式都会传递抓取到的请求头（含 Cookie / Authorization 等认证头，仅剔除传输噪音头）：POST 模式随任务提交，跳转模式经 URL hash 传递（hash 不随 HTTP 请求发送到服务端）。账号库没有对应登录态时也能用抓取到的请求头正常下载；账号库 Cookie 仍按站点域自动注入，任务头里显式 Cookie 优先。
- 面板支持关键词搜索、按类型筛选、多选批量下载/删除、单条移除；列表增量渲染，重复扫描不会重排或打断点击。
- 界面跟随浏览器语言（中文 / English）与系统深色模式；设置页提供「测试连接」校验 WebUI 地址与访问密码。

## 导入登录态到账号库

面板右上角 🔐 按钮或扩展菜单「导入登录态到 WebUI」可把当前站点（B 站 / 微博 / 抖音）的 Cookie 提交到 WebUI 账号库（`POST /api/accounts`）。

- **读取方式**：优先 `GM_cookie`（可含 HttpOnly Cookie），依次尝试 `{ url }` → `{ domain }` → `{}`；不可用或失败时降级为 `document.cookie` 并明确提示。
- **只提交目标站点**：仅保留属于该站点根域（含子域）的 Cookie，其它站点的登录态不会提交。
- **不落盘**：Cookie 只在内存中流转，脚本自身状态（WebUI 地址、访问密码）只写入 GM 存储，不污染站点 `localStorage`。
- **权限**：需要 `@grant GM_cookie`、`@grant GM_xmlhttpRequest`（配 `@connect *`，因为 WebUI 地址由用户自行配置）。

### HttpOnly Cookie 需要额外开启

| 管理器 | 开启方式 |
|---|---|
| Tampermonkey | 设置 → 配置模式「高级」→ 安全 → 「允许脚本访问 Cookie」设为 All；且 **HttpOnly 仅 Beta 版支持** |
| Violentmonkey | ≥ 2.35.1：扩展设置 → 高级，以及本脚本设置中开启「允许 GM_cookie 访问 HTTP-only cookies」（全局与脚本级都要开） |

未开启时脚本会降级并在结果中提示「未包含 HttpOnly Cookie，登录态可能不完整」（例如 B 站的 `SESSDATA` 是 HttpOnly）。

Cookie 读取的兼容封装参考 [cookie-storage-inspector](https://github.com/lzwme/violentmonkey-scripts/blob/main/scripts/cookie-storage-inspector.user.js)。

## 扩展参考

- [Violentmonkey 暴力猴文档](https://violentmonkey.github.io)
- [Tampermonkey 油猴文档](https://www.tampermonkey.net/documentation.php)
