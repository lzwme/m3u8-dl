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
- 下载跳转地址兼容 WebUI 的 `/page/download?from=capture&action=new` 参数格式，headers 通过 URL hash 传递。

## 扩展参考

- [Violentmonkey 暴力猴文档](https://violentmonkey.github.io)
- [Tampermonkey 油猴文档](https://www.tampermonkey.net/documentation.php)
