/**
 * 标题/链接解析的纯函数已移到根包 `src/shared/`，前后端共用同一份实现。
 *
 * 前端通过 tsconfig paths + vite alias 直接引用源文件，避免两份逻辑漂移。
 */
export { optimizeTitle, parseBatchUrlRows, urlsTextFormat, validBatchRows, type BatchUrlRow } from '@lzwme/m3u8-dl/shared';
