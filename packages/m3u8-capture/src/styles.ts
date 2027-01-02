/**
 * 用户脚本设计系统：深色玻璃质感 + 克制动效 + 线性图标。
 *
 * 样式在 Tailwind / SweetAlert2 之后注入 Shadow DOM，统一覆盖其默认外观；
 * 全部动效遵循 prefers-reduced-motion。
 */

export const UI_STYLES = `
:host {
  all: initial;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  font-size: 14px;
  color-scheme: dark;
  --mc-bg: rgba(15, 20, 34, 0.82);
  --mc-bg-solid: #141a2b;
  --mc-surface: rgba(255, 255, 255, 0.045);
  --mc-surface-hover: rgba(255, 255, 255, 0.095);
  --mc-input-bg: rgba(8, 12, 22, 0.32);
  --mc-border: rgba(255, 255, 255, 0.11);
  --mc-border-strong: rgba(255, 255, 255, 0.22);
  --mc-text: #f2f5fc;
  --mc-muted: #a5b0c7;
  --mc-faint: #75829d;
  --mc-accent: #7894ff;
  --mc-accent-2: #a06bff;
  --mc-accent-soft: rgba(120, 148, 255, 0.16);
  --mc-success: #56d69a;
  --mc-success-soft: rgba(86, 214, 154, 0.14);
  --mc-violet: #b78bff;
  --mc-violet-soft: rgba(183, 139, 255, 0.14);
  --mc-danger: #ff7a90;
  --mc-gradient: linear-gradient(135deg, #6f8bff 0%, #9a6bff 100%);
  --mc-shadow: 0 28px 64px -16px rgba(0, 0, 0, 0.58), 0 6px 20px rgba(0, 0, 0, 0.24);
  --mc-ease: cubic-bezier(0.16, 1, 0.3, 1);
}

@media (prefers-color-scheme: light) {
  :host {
    color-scheme: light;
    --mc-bg: rgba(255, 255, 255, 0.86);
    --mc-bg-solid: #ffffff;
    --mc-surface: rgba(22, 32, 58, 0.035);
    --mc-surface-hover: rgba(22, 32, 58, 0.075);
    --mc-input-bg: rgba(22, 32, 58, 0.04);
    --mc-border: rgba(22, 32, 58, 0.11);
    --mc-border-strong: rgba(22, 32, 58, 0.22);
    --mc-text: #1a2236;
    --mc-muted: #5a6882;
    --mc-faint: #8492ab;
    --mc-accent: #4e6be8;
    --mc-accent-2: #7d4ce0;
    --mc-accent-soft: rgba(78, 107, 232, 0.12);
    --mc-success: #15996a;
    --mc-success-soft: rgba(21, 153, 106, 0.12);
    --mc-violet: #7c4ad4;
    --mc-violet-soft: rgba(124, 74, 212, 0.12);
    --mc-danger: #dc4663;
    --mc-gradient: linear-gradient(135deg, #4e6be8 0%, #7d4ce0 100%);
    --mc-shadow: 0 28px 60px -18px rgba(24, 36, 68, 0.24), 0 6px 20px rgba(24, 36, 68, 0.08);
  }
}

* { box-sizing: border-box; }
.hidden { display: none !important; }
button, input, select, textarea { font: inherit; }
button { -webkit-tap-highlight-color: transparent; }
#m3u8-capture-swal-container,
#m3u8-capture-swal-container * { pointer-events: auto !important; }

/* 悬浮球：微光呼吸环 + 悬浮抬升 */
.mc-fab {
  position: fixed;
  width: 52px;
  height: 52px;
  border: 1px solid rgba(255, 255, 255, 0.28);
  border-radius: 50%;
  background: var(--mc-gradient);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: grab;
  pointer-events: auto;
  touch-action: none;
  user-select: none;
  box-shadow: 0 12px 28px -8px rgba(111, 139, 255, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.28);
  transition: transform 0.22s var(--mc-ease), box-shadow 0.22s var(--mc-ease);
  will-change: transform;
}
.mc-fab::before {
  content: '';
  position: absolute;
  inset: -5px;
  border-radius: 50%;
  border: 1px solid rgba(120, 148, 255, 0.55);
  animation: mcBreathe 3.2s ease-out infinite;
  pointer-events: none;
}
.mc-fab:hover {
  transform: scale(1.07);
  box-shadow: 0 16px 34px -8px rgba(111, 139, 255, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.38);
}
.mc-fab:active { cursor: grabbing; }
.mc-fab:focus-visible { outline: 2px solid var(--mc-accent); outline-offset: 4px; }
.mc-fab.is-dragging { transition: none; transform: scale(1.04); }
.mc-fab svg { width: 23px; height: 23px; filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.2)); }
.mc-fab-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  border-radius: 10px;
  background: #ff5f7e;
  border: 2px solid var(--mc-bg-solid);
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.3);
}
.mc-fab-badge.pop { animation: mcBadgePop 0.32s var(--mc-ease); }

/* 主面板 */
#m3u8-capture-panel {
  position: fixed;
  width: 420px;
  max-width: calc(100vw - 24px);
  max-height: min(82vh, 720px);
  display: flex;
  flex-direction: column;
  background: var(--mc-bg);
  backdrop-filter: blur(26px) saturate(170%);
  -webkit-backdrop-filter: blur(26px) saturate(170%);
  border: 1px solid var(--mc-border);
  border-radius: 16px;
  box-shadow: var(--mc-shadow);
  color: var(--mc-text);
  overflow: hidden;
  pointer-events: auto;
  transform-origin: top right;
  transition: transform 0.24s var(--mc-ease), opacity 0.2s ease, box-shadow 0.24s var(--mc-ease);
}
#m3u8-capture-panel::before {
  content: '';
  position: absolute;
  top: 0;
  left: 16px;
  right: 16px;
  height: 1px;
  background: linear-gradient(90deg, transparent, var(--mc-accent), var(--mc-accent-2), transparent);
  opacity: 0.75;
  z-index: 2;
  pointer-events: none;
}
#m3u8-capture-panel.panel-enter { animation: mcPanelIn 0.26s var(--mc-ease) both; }
#m3u8-capture-panel.panel-leave {
  opacity: 0;
  transform: translateY(6px) scale(0.98);
  pointer-events: none;
}
#m3u8-capture-panel.is-dragging {
  transform: scale(1.012);
  box-shadow: 0 36px 80px -16px rgba(0, 0, 0, 0.65), 0 8px 24px rgba(0, 0, 0, 0.3);
  transition: box-shadow 0.2s var(--mc-ease);
}

/* 顶栏 */
.mc-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 13px 14px 13px 16px;
  background: var(--mc-surface);
  border-bottom: 1px solid var(--mc-border);
  cursor: grab;
  user-select: none;
  touch-action: none;
}
.mc-header:active { cursor: grabbing; }
.mc-brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.mc-brand-icon {
  width: 28px;
  height: 28px;
  border-radius: 9px;
  background: var(--mc-gradient);
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  box-shadow: 0 4px 12px -3px rgba(120, 148, 255, 0.6);
  flex-shrink: 0;
}
.mc-brand-icon svg { width: 15px; height: 15px; }
.mc-brand-title {
  font-size: 13.5px;
  font-weight: 650;
  letter-spacing: 0.01em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mc-count {
  padding: 2px 8px;
  border-radius: 8px;
  background: var(--mc-accent-soft);
  color: var(--mc-accent);
  font-size: 11px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  transition: transform 0.2s var(--mc-ease);
}
.mc-count.pop { animation: mcBadgePop 0.3s var(--mc-ease); }
.mc-header-actions { display: flex; align-items: center; gap: 3px; flex-shrink: 0; }
.mc-icon-btn {
  width: 32px;
  height: 32px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--mc-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.18s ease, color 0.18s ease, border-color 0.18s ease, transform 0.18s var(--mc-ease);
}
.mc-icon-btn svg { width: 15px; height: 15px; }
.mc-icon-btn:hover {
  background: var(--mc-surface-hover);
  border-color: var(--mc-border);
  color: var(--mc-text);
  transform: translateY(-1px);
}
.mc-icon-btn:active { transform: scale(0.92); }
.mc-icon-btn:focus-visible, .mc-search:focus-visible, .mc-select:focus-visible, .mc-chip-btn:focus-visible, .mc-btn:focus-visible {
  outline: 2px solid var(--mc-accent);
  outline-offset: 2px;
}
.mc-icon-btn.active {
  background: var(--mc-accent-soft);
  border-color: rgba(120, 148, 255, 0.35);
  color: var(--mc-accent);
}

/* 工具栏 */
.mc-toolbar {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 14px;
  background: var(--mc-surface);
  border-bottom: 1px solid var(--mc-border);
}
.mc-filter-row { display: flex; gap: 7px; }
.mc-search, .mc-select {
  height: 34px;
  border-radius: 9px;
  border: 1px solid var(--mc-border);
  background: var(--mc-input-bg);
  color: var(--mc-text);
  font-size: 12px;
  outline: none;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.mc-search { flex: 1; min-width: 0; padding: 0 11px; }
.mc-search::placeholder { color: var(--mc-faint); }
.mc-select { padding: 0 9px; cursor: pointer; }
.mc-select option { background: var(--mc-bg-solid); color: var(--mc-text); }
.mc-search:focus, .mc-select:focus {
  border-color: var(--mc-accent);
  box-shadow: 0 0 0 3px var(--mc-accent-soft);
}
.mc-batch-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--mc-border);
  font-size: 11.5px;
  color: var(--mc-muted);
}
.mc-batch-actions { display: flex; gap: 5px; }
.mc-chip-btn {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  color: var(--mc-text);
  font-size: 11px;
  font-weight: 550;
  cursor: pointer;
  transition: background 0.18s ease, transform 0.18s var(--mc-ease), border-color 0.18s ease;
}
.mc-chip-btn:hover { background: var(--mc-surface-hover); border-color: var(--mc-border-strong); transform: translateY(-1px); }
.mc-chip-btn:active { transform: scale(0.96); }
.mc-chip-btn.primary {
  border-color: transparent;
  background: var(--mc-gradient);
  color: #fff;
  box-shadow: 0 4px 12px -4px rgba(120, 148, 255, 0.65);
}
.mc-chip-btn.primary:hover { filter: brightness(1.08); }
.mc-chip-btn.danger { color: var(--mc-danger); }
.mc-chip-btn.danger:hover { background: rgba(255, 122, 144, 0.12); border-color: rgba(255, 122, 144, 0.35); }

/* 列表 */
.mc-content {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
  scrollbar-width: thin;
  scrollbar-color: var(--mc-border-strong) transparent;
}
.mc-content::-webkit-scrollbar { width: 6px; }
.mc-content::-webkit-scrollbar-thumb { background: var(--mc-border-strong); border-radius: 4px; }
.mc-list { display: flex; flex-direction: column; gap: 8px; }
.mc-item {
  position: relative;
  padding: 11px 12px;
  border-radius: 12px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  transition: transform 0.2s var(--mc-ease), border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease;
}
.mc-item:hover {
  transform: translateY(-1.5px);
  border-color: var(--mc-border-strong);
  background: var(--mc-surface-hover);
  box-shadow: 0 10px 26px -16px rgba(0, 0, 0, 0.65);
}
.mc-item.selected {
  border-color: rgba(120, 148, 255, 0.55);
  background: var(--mc-accent-soft);
}
.mc-item.enter { animation: mcItemIn 0.3s var(--mc-ease) both; }
.mc-item-head { display: flex; align-items: center; gap: 7px; margin-bottom: 5px; min-width: 0; }
.mc-check {
  width: 15px;
  height: 15px;
  accent-color: var(--mc-accent);
  cursor: pointer;
  flex-shrink: 0;
  margin: 0;
}
.mc-item-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--mc-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.mc-tag {
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 9.5px;
  font-weight: 750;
  letter-spacing: 0.04em;
  flex-shrink: 0;
  background: var(--mc-surface-hover);
  color: var(--mc-muted);
}
.mc-tag.m3u8 { background: var(--mc-accent-soft); color: var(--mc-accent); }
.mc-tag.video { background: var(--mc-success-soft); color: var(--mc-success); }
.mc-tag.audio { background: var(--mc-violet-soft); color: var(--mc-violet); }
.mc-item-size {
  font-size: 10px;
  color: var(--mc-faint);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}
.mc-item-url {
  font-size: 10.5px;
  color: var(--mc-faint);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
.mc-remove-btn {
  margin-left: auto;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--mc-faint);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: color 0.16s ease, background 0.16s ease;
}
.mc-remove-btn svg { width: 12px; height: 12px; }
.mc-remove-btn:hover { color: var(--mc-danger); background: rgba(255, 122, 144, 0.12); }
.mc-actions { display: flex; gap: 6px; margin-top: 10px; }
.mc-btn {
  position: relative;
  overflow: hidden;
  flex: 1;
  height: 31px;
  border-radius: 8px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  color: var(--mc-text);
  font-size: 11.5px;
  font-weight: 550;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  transition: transform 0.18s var(--mc-ease), background 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}
.mc-btn svg { width: 13px; height: 13px; }
.mc-btn:hover { background: var(--mc-surface-hover); border-color: var(--mc-border-strong); transform: translateY(-1px); }
.mc-btn:active { transform: scale(0.96); }
.mc-btn.primary {
  border-color: transparent;
  background: var(--mc-gradient);
  color: #fff;
  box-shadow: 0 5px 16px -6px rgba(120, 148, 255, 0.75);
}
.mc-btn.primary::after {
  content: '';
  position: absolute;
  inset: 0;
  background: linear-gradient(110deg, transparent 25%, rgba(255, 255, 255, 0.22) 50%, transparent 75%);
  transform: translateX(-110%);
  transition: transform 0.55s var(--mc-ease);
}
.mc-btn.primary:hover::after { transform: translateX(110%); }
.mc-btn.primary:hover { filter: brightness(1.07); }
.mc-btn.copied { border-color: rgba(86, 214, 154, 0.5); background: var(--mc-success-soft); color: var(--mc-success); }

/* 空态 */
.mc-empty { padding: 46px 18px; text-align: center; color: var(--mc-muted); }
.mc-empty-icon {
  width: 54px;
  height: 54px;
  margin: 0 auto 14px;
  border-radius: 16px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--mc-faint);
}
.mc-empty-icon svg { width: 24px; height: 24px; }
.mc-empty-title { font-size: 13px; font-weight: 600; color: var(--mc-text); }
.mc-empty-hint { font-size: 11px; color: var(--mc-faint); line-height: 1.65; margin-top: 6px; }

/* 轻量 toast */
#m3u8-capture-toast {
  position: fixed;
  left: 50%;
  bottom: 24px;
  transform: translate(-50%, 10px);
  max-width: min(420px, 90vw);
  padding: 9px 15px;
  border-radius: 10px;
  background: var(--mc-bg-solid);
  backdrop-filter: blur(18px);
  border: 1px solid var(--mc-border);
  border-left: 3px solid var(--mc-accent);
  color: var(--mc-text);
  font-size: 12px;
  box-shadow: var(--mc-shadow);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.22s ease, transform 0.26s var(--mc-ease);
  z-index: 1060;
}
#m3u8-capture-toast.show { opacity: 1; transform: translate(-50%, 0); }

/* 弹窗统一玻璃质感 */
#m3u8-capture-swal-container .swal2-popup {
  background: var(--mc-bg-solid) !important;
  backdrop-filter: blur(26px) saturate(150%);
  -webkit-backdrop-filter: blur(26px) saturate(150%);
  border: 1px solid var(--mc-border) !important;
  border-radius: 16px !important;
  box-shadow: var(--mc-shadow) !important;
  color: var(--mc-text) !important;
  font-family: inherit !important;
  padding: 22px 24px !important;
}
#m3u8-capture-swal-container .swal2-title { color: var(--mc-text) !important; font-size: 17px !important; font-weight: 650 !important; }
#m3u8-capture-swal-container .swal2-html-container { color: var(--mc-muted) !important; font-size: 13px !important; margin: 0.8em 0 !important; }
#m3u8-capture-swal-container .swal2-input,
#m3u8-capture-swal-container .swal2-textarea,
#m3u8-capture-swal-container .swal2-select {
  background: var(--mc-input-bg) !important;
  border: 1px solid var(--mc-border) !important;
  border-radius: 9px !important;
  color: var(--mc-text) !important;
  font-size: 12.5px !important;
  box-shadow: none !important;
}
#m3u8-capture-swal-container .swal2-input:focus,
#m3u8-capture-swal-container .swal2-textarea:focus,
#m3u8-capture-swal-container .swal2-select:focus {
  border-color: var(--mc-accent) !important;
  box-shadow: 0 0 0 3px var(--mc-accent-soft) !important;
}
#m3u8-capture-swal-container .swal2-confirm {
  background: var(--mc-gradient) !important;
  border: none !important;
  border-radius: 9px !important;
  font-weight: 600 !important;
  box-shadow: 0 5px 16px -6px rgba(120, 148, 255, 0.75) !important;
  transition: filter 0.18s ease, transform 0.18s var(--mc-ease) !important;
}
#m3u8-capture-swal-container .swal2-confirm:hover { filter: brightness(1.08); transform: translateY(-1px); }
#m3u8-capture-swal-container .swal2-cancel {
  background: var(--mc-surface) !important;
  border: 1px solid var(--mc-border) !important;
  border-radius: 9px !important;
  color: var(--mc-text) !important;
  box-shadow: none !important;
}
#m3u8-capture-swal-container .swal2-cancel:hover { background: var(--mc-surface-hover) !important; }
#m3u8-capture-swal-container .swal2-validation-message {
  background: var(--mc-surface) !important;
  color: var(--mc-danger) !important;
  border-radius: 8px !important;
}

.mc-details {
  border: 1px solid var(--mc-border);
  border-radius: 11px;
  background: var(--mc-surface);
  margin-bottom: 9px;
  overflow: hidden;
}
.mc-details:last-child { margin-bottom: 0; }
.mc-details summary {
  padding: 10px 13px;
  font-size: 12.5px;
  font-weight: 650;
  color: var(--mc-text);
  cursor: pointer;
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  transition: background 0.16s ease;
}
.mc-details summary::-webkit-details-marker { display: none; }
.mc-details summary:hover { background: var(--mc-surface-hover); }
.mc-details summary::after {
  content: '';
  width: 6px;
  height: 6px;
  border-right: 1.5px solid var(--mc-muted);
  border-bottom: 1.5px solid var(--mc-muted);
  transform: rotate(45deg);
  transition: transform 0.2s var(--mc-ease);
  margin-right: 2px;
}
.mc-details[open] summary::after { transform: rotate(225deg); }
.mc-details-body { padding: 2px 13px 13px; }
.mc-field-label { display: block; font-size: 11.5px; font-weight: 600; color: var(--mc-text); margin: 10px 0 5px; }
.mc-field {
  width: 100%;
  padding: 8px 10px;
  border-radius: 9px;
  border: 1px solid var(--mc-border);
  background: var(--mc-input-bg);
  color: var(--mc-text);
  font-size: 12px;
  outline: none;
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.mc-field:focus { border-color: var(--mc-accent); box-shadow: 0 0 0 3px var(--mc-accent-soft); }
.mc-field::placeholder { color: var(--mc-faint); }
.mc-hint { font-size: 10.5px; color: var(--mc-faint); line-height: 1.55; margin: 5px 0 4px; }
.mc-hint.ok { color: var(--mc-success); }
.mc-hint.err { color: var(--mc-danger); }
.mc-code {
  display: block;
  word-break: break-all;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--mc-input-bg);
  border: 1px solid var(--mc-border);
  color: var(--mc-muted);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 11px;
  line-height: 1.5;
}
#m3u8-capture-swal-container .swal2-html-container ul { text-align: left; }
#m3u8-capture-swal-container .swal2-html-container li + li { margin-top: 4px; }
.mc-inline-btn {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid rgba(120, 148, 255, 0.4);
  background: var(--mc-accent-soft);
  color: var(--mc-accent);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.16s ease, transform 0.16s var(--mc-ease);
}
.mc-inline-btn:hover { background: rgba(120, 148, 255, 0.24); transform: translateY(-1px); }
.mc-check-row { display: flex; align-items: center; gap: 8px; margin-top: 11px; cursor: pointer; }
.mc-check-row input { width: 15px; height: 15px; accent-color: var(--mc-accent); margin: 0; }
.mc-check-row span { font-size: 12px; font-weight: 550; color: var(--mc-text); }

@keyframes mcBreathe {
  0% { transform: scale(0.96); opacity: 0.65; }
  70% { transform: scale(1.24); opacity: 0; }
  100% { transform: scale(1.24); opacity: 0; }
}
@keyframes mcBadgePop {
  0% { transform: scale(0.75); }
  55% { transform: scale(1.18); }
  100% { transform: scale(1); }
}
@keyframes mcPanelIn {
  from { opacity: 0; transform: translateY(10px) scale(0.97); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes mcItemIn {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 600px) {
  #m3u8-capture-swal-container .swal2-container { padding: 4px !important; }
  #m3u8-capture-swal-container .swal2-popup { padding: 14px 10px !important; }
  #m3u8-capture-swal-container .swal2-html-container { padding: 0.2em 0 0 !important; }
  .mc-details summary { padding: 9px 10px; }
  .mc-details-body { padding: 2px 10px 10px; }
}

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
`;

/** 简洁线性图标（stroke 1.7，currentColor） */
function icon(paths: string, viewBox = '0 0 24 24'): string {
  return `<svg viewBox="${viewBox}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
}

export const ICONS = {
  brand: icon('<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M2.5 9h4.5M2.5 15h4.5M17 9h4.5M17 15h4.5"/>'),
  select: icon('<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12 2.7 2.7L16.5 9"/>'),
  lock: icon('<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>'),
  settings: icon(
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1-2 2-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21h-2.8v-.7a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1-2-2 .1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3v-2.8h.7a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1 2-2 .1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3h2.8v.7a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1 2 2-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21v2.8h-.7a1.6 1.6 0 0 0-1.5 1Z"/>'
  ),
  minimize: icon('<path d="M5 12h14"/>'),
  trash: icon('<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),
  search: icon('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  download: icon('<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'),
  play: icon('<circle cx="12" cy="12" r="9"/><path d="m10 8.5 6 3.5-6 3.5z"/>'),
  copy: icon('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>'),
  close: icon('<path d="M6 6l12 12M18 6 6 18"/>'),
  empty: icon('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><circle cx="8" cy="10" r="1.5"/><path d="m3 16 5-4 4 3 3-2.5 6 4.5"/>'),
};
