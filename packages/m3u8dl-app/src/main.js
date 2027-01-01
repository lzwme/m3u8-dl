const { app, ipcMain, BrowserWindow, Tray, nativeImage, Menu, shell, dialog, webContents, session } = require('electron');
const fs = require('node:fs');
const { homedir } = require('node:os');
const path = require('node:path');
const url = require('node:url');

const isDev = !app.isPackaged;
const baseDir = path.resolve(__dirname, isDev ? '../../..' : '..');
/** 站点元数据与账号库/WebUI 共用同一份共享模块（由根包编译到 cjs/shared/） */
const { ACCOUNT_SITE_META } = require(path.resolve(baseDir, './cjs/shared/account-sites.js'));
const config = {
  title: 'M3U8 Downloader',
  logo: path.resolve(baseDir, 'client/logo.png'),
};

const utils = {
  async findFreePort(start = 6600, end = 99_999, port = 0) {
    return new Promise(resolve => {
      if (!port || port < start) port = start;
      if (port > end) throw new Error(`Could not find free port in range: ${start}-${end}`);

      const http = require('node:http');
      const server = http.createServer();
      server
        .listen(port, () => {
          server.close();
          resolve(port);
        })
        .on('error', () => resolve(utils.findFreePort(start, end, port + 1)));
    });
  },
  /**
   * 等待内置 DLServer 就绪后再加载页面。
   * DLServer 构造后的 init() 是异步的（loadConfig/loadCache/动态 import express 等），
   * 若立即 loadURL 会大概率撞上 ERR_CONNECTION_REFUSED，窗口停留在空白错误页（issue：win 版打开全白）。
   */
  waitForServerReady(port, timeout = 30_000) {
    const http = require('node:http');
    const start = Date.now();
    return new Promise((resolve, reject) => {
      const retry = () => {
        if (Date.now() - start > timeout) reject(new Error(`DLServer not ready on port ${port} within ${timeout}ms`));
        else setTimeout(ping, 200);
      };
      const ping = () => {
        const req = http.get(`http://127.0.0.1:${port}/healthcheck`, res => {
          res.resume();
          if (res.statusCode === 200) resolve();
          else retry();
        });
        req.on('error', retry);
        req.setTimeout(2000, () => req.destroy());
      };
      ping();
    });
  },
};

const initAutoUpdater = mWindow => {
  const { autoUpdater } = require('electron-updater');
  const messages = {
    error: '检查更新出错',
    checking: '正在检查更新……',
    updateAva: '检测到新版本，正在下载……',
    updateNotAva: '已是最新版本，无需更新',
  };
  const sendUpdateMessage = text => mWindow.webContents.send('message', text);

  if (isDev) {
    autoUpdater.forceDevUpdateConfig = true;
    autoUpdater.updateConfigPath = path.join(__dirname, '../dev-app-update.yml');
  }

  autoUpdater.autoDownload = false;
  autoUpdater.removeAllListeners();

  autoUpdater.on('error', error => sendUpdateMessage(`${messages.error}:${error}`));

  autoUpdater.on('checking-for-update', () => sendUpdateMessage(messages.checking));

  autoUpdater.on('update-available', (info) => {
    console.log('update-available:', info);
    dialog
      .showMessageBox({
        type: 'info',
        title: '应用有新的更新',
        message: `发现新版本[${info.version}]，是否现在更新？\n${info.releaseNotes}`,
        buttons: ['是', '否'],
      })
      .then(({ response }) => {
        if (response === 0) {
          autoUpdater.downloadUpdate();
          sendUpdateMessage(messages.updateAva);
        }
      });
  });

  autoUpdater.on('update-not-available', () => sendUpdateMessage(messages.updateNotAva));

  autoUpdater.on('download-progress', progress => {
    if (isDev) console.log('downloadProgress:', progress);
    mWindow.webContents.send('downloadProgress', progress);
  });

  autoUpdater.on('update-downloaded', () => {
    dialog
      .showMessageBox({ title: '安装更新', message: '更新下载完毕，应用将重启并进行安装' })
      .then(() => setImmediate(() => autoUpdater.quitAndInstall()));
  });

  ipcMain.on('checkForUpdate', () => autoUpdater.checkForUpdates());
  ipcMain.on('checkAppVersion', () => mWindow.webContents.send('version', app.getVersion()));
};

const T = {
  mainWindow: null,
  tray: null,
  webBrowserWindow: null,
  async createMainWindow() {
    const mainWindow = new BrowserWindow({
      title: config.title,
      icon: config.logo,
      menuBarVisible: false,
      autoHideMenuBar: true,
      width: 1200,
      height: 800,
      webPreferences: {
        nodeIntegration: true,
        devTools: true,
        contextIsolation: true,
        preload: path.resolve(__dirname, 'preload.js'),
      },
    });

    if (isDev && process.env.DS_DEV_CREATE_DL_SERVER !== '1') {
      mainWindow.webContents.openDevTools();
      mainWindow.loadURL(process.env.DS_DEV_URL || 'http://localhost:5173');
    } else {
      const { DLServer } = require(path.resolve(baseDir, './cjs/server/download-server.js'));
      const userHome = homedir();
      const port = await utils.findFreePort();

      if (!process.env.DS_SAVE_DIR) process.env.DS_SAVE_DIR = path.resolve(userHome, 'Downloads');

      // ffmpeg 为可选组件：不随包发布，由用户在 WebUI 配置页按需下载，或依赖系统 PATH 中的 ffmpeg。
      // 安装路径为 ~/.m3u8-dl/bin/ffmpeg[.exe]，服务端的 ffmpeg 状态探测会自动识别，无需在此设置 DS_FFMPEG_PATH。

      // 目录统一由 DS_BASE_DIR 派生（默认 ~/.m3u8-dl），与服务端保持一致。
      // 注意不能命名为 baseDir：外层 baseDir 是应用代码目录，同名块级声明会让上面的 require 触发 TDZ ReferenceError。
      const dataBaseDir = process.env.DS_BASE_DIR || path.resolve(userHome, '.m3u8-dl');
      let configPath = process.env.DS_CONFIG_PATH || path.resolve(dataBaseDir, 'cache/config.json');

      // 旧版 Electron 的配置在 ~/.m3u8-dl/config.json，迁移到新的 cache/config.json，避免升级后设置丢失
      const legacyConfigPath = path.resolve(userHome, '.m3u8-dl/config.json');
      if (!process.env.DS_CONFIG_PATH && !fs.existsSync(configPath) && fs.existsSync(legacyConfigPath)) {
        try {
          fs.mkdirSync(path.dirname(configPath), { recursive: true });
          fs.copyFileSync(legacyConfigPath, configPath);
        } catch (error) {
          console.error('[Main] 迁移旧配置失败，继续使用旧配置文件:', error);
          configPath = legacyConfigPath;
        }
      }

      const dlServer = new DLServer({
        port,
        cacheDir: process.env.DS_CACHE_DIR || path.resolve(dataBaseDir, 'cache'),
        configPath,
      });

      if (isDev) mainWindow.webContents.openDevTools();

      // 必须等内置服务真正开始监听后再加载页面，否则会因启动竞态得到空白错误页
      await utils.waitForServerReady(port);
      // 服务端默认只监听 127.0.0.1，直接访问 IPv4 回环地址避免 localhost 解析到 ::1 导致连接被拒
      const appUrl = `http://127.0.0.1:${port}/?from=app`;
      mainWindow.loadURL(appUrl);

      // 兜底：主框架加载失败（如服务尚未就绪、端口被瞬时占用）时自动重试，避免窗口永久白屏
      let failRetryTimes = 0;
      mainWindow.webContents.on('did-fail-load', (_event, errorCode, _desc, _url, isMainFrame) => {
        if (!isMainFrame || errorCode === -3 || failRetryTimes >= 10) return; // -3: ERR_ABORTED
        failRetryTimes++;
        console.error(`[Main] load failed(${errorCode}), retry ${failRetryTimes}...`);
        setTimeout(() => {
          if (!mainWindow.isDestroyed()) mainWindow.loadURL(appUrl);
        }, 1000);
      });
    }

    mainWindow.on('close', () => {
      if (!this.mainWindow.isDestroyed()) this.exit();
    });

    mainWindow.on('closed', () => (this.mainWindow = null));
    mainWindow.on('minimize', () => mainWindow.hide());

    mainWindow.webContents.on('devtools-opened', () => setImmediate(() => mainWindow.focus()));

    initAutoUpdater(mainWindow);
    this.initWebBrowser(mainWindow);
    return mainWindow;
  },
  initWebBrowser(mainWindow) {
    const mediaUrls = new Map();
    let currentPageTitle = '';
    let currentUrl = '';

    const clearData = () => {
      mediaUrls.clear();
      currentPageTitle = '';
    };

    /**
     *
     * @returns {BrowserWindow}
     * @description 创建浏览器窗口
     */
    const createWebBrowserWindow = () => {
      if (this.webBrowserWindow && !this.webBrowserWindow.isDestroyed()) {
        return this.webBrowserWindow;
      }

      // 创建可见的浏览器窗口用于加载网页并提取 m3u8
      this.webBrowserWindow = new BrowserWindow({
        width: 1000,
        height: 700,
        show: false, // 初始不显示，等待前端请求显示
        title: '网页浏览器',
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
          webSecurity: false, // 禁用 webSecurity 以允许加载外部网页内容
          partition: 'web-browser', // 使用独立的 session
          devTools: isDev, // 开发模式下启用 devtools
          // 禁用可能导致问题的功能
          spellcheck: false,
          enableWebSQL: false,
          // 允许运行不安全内容
          allowRunningInsecureContent: true,
        },
      });

      // 设置权限处理器，避免某些权限相关的错误
      this.webBrowserWindow.webContents.session.setPermissionRequestHandler((details, callback) => {
        // 允许基本权限，拒绝可能导致问题的权限
        if (details.permission === 'notifications' || details.permission === 'geolocation') {
          typeof callback === 'function' && callback(false);
        } else {
          typeof callback === 'function' && callback(true);
        }
      });

      // 规范化 URL 用于去重比较（去除查询参数中的时间戳等动态参数）
      const normalizeUrl = (urlString) => {
        try {
          const urlObj = new URL(urlString);
          // 保留基础路径，去除查询参数（因为很多查询参数是动态的，如时间戳、token等）
          return `${urlObj.protocol}//${urlObj.host}${urlObj.pathname}`;
        } catch {
          // 如果 URL 解析失败，返回原 URL
          return urlString;
        }
      };

      // 监听网络请求，提取 m3u8 和 mp4 视频地址
      this.webBrowserWindow.webContents.session.webRequest.onBeforeSendHeaders(
        { urls: ['*://*/*'] },
        async (details, callback) => {
          const url = details.url;
          const headers = details.requestHeaders;

          // 检查是否是 m3u8 或 mp4 视频文件
          if (/\.(m3u8|mp4|mov|mkv|mp3|m4a|ogg)(\?|$|#)/i.test(url)) {
            // 使用规范化后的 URL 进行去重比较
            const normalizedUrl = normalizeUrl(url);
            let isNew = true;

            // 检查是否已存在相同的基础 URL
            for (const [existingUrl] of mediaUrls) {
              if (normalizeUrl(existingUrl) === normalizedUrl) {
                isNew = false;
                break;
              }
            }

            if (isNew) {
              // 获取发起请求的窗口信息
              const requestWebContents = details.webContents || (details.webContentsId ? webContents.fromId(details.webContentsId) : null);
              let pageUrl = '';
              let title = currentPageTitle || '';
              const notifyM3u8Found = () => {
                mediaUrls.set(url, { title, headers });
                  mainWindow.webContents.send('web-browser:m3u8-found', {
                    url,
                    title,
                    headers,
                    pageUrl: pageUrl || currentUrl,
                  });
              };

              // 尝试从请求的 webContents 获取页面 URL 和标题
              if (requestWebContents && !requestWebContents.isDestroyed()) {
                try {
                  // 优先使用当前页面的 URL，如果获取失败则使用 referrer
                  try {
                    pageUrl = requestWebContents.getURL();
                  } catch {
                    pageUrl = details.referrer || currentUrl;
                  }

                  // 异步获取页面标题
                  // 优先从 h1.title、h2.title、h1、h2 提取
                  const jsCode = ['h1.title', 'h2.title', 'h1', 'h2'].map(h => `document.querySelector("${h}")?.textContent`).join(' || ');
                  requestWebContents.executeJavaScript(jsCode).then(t => {
                    console.log('[WebBrowser] page title:', t, 'from URL:', pageUrl);
                    title = t || '';
                    notifyM3u8Found();
                  }).catch(err => {
                    console.error('[WebBrowser] get page title failed:', err);
                    notifyM3u8Found();
                  });
                } catch (err) {
                  console.error('[WebBrowser] get page info failed:', err);
                  notifyM3u8Found();
                }
              } else {
                notifyM3u8Found();
              }
            }
          }
          // 必须返回 requestHeaders 以允许请求继续
          callback({ requestHeaders: details.requestHeaders });
        }
      );

      // 监听页面导航
      this.webBrowserWindow.webContents.on('will-navigate', (event, navigationUrl) => {
        console.log('[WebBrowser] prepare to navigate to:', navigationUrl);
        currentUrl = navigationUrl;
        mainWindow.webContents.send('web-browser:navigation', { url: navigationUrl });
      });

      // 监听 DOM 内容加载完成
      this.webBrowserWindow.webContents.on('dom-ready', () => {
        console.log('[WebBrowser] DOM ready');
      });

      // 监听页面加载完成，获取页面标题和 URL
      this.webBrowserWindow.webContents.on('did-finish-load', async () => {
        try {
          const pageUrl = this.webBrowserWindow.webContents.getURL();
          console.log('[WebBrowser] page loaded:', pageUrl);

          // 检查 DOM 是否为空
          const bodyHTML = await this.webBrowserWindow.webContents.executeJavaScript(`
            document.body ? document.body.innerHTML.length : 0
          `);
          console.log('[WebBrowser] DOM body content length:', bodyHTML);

          const title = await this.webBrowserWindow.webContents.executeJavaScript('document.title');
          currentPageTitle = title || '';
          currentUrl = pageUrl;

          console.log('[WebBrowser] page title:', currentPageTitle);

          mainWindow.webContents.send('web-browser:page-title', currentPageTitle);
          mainWindow.webContents.send('web-browser:url-changed', currentUrl);

          // 发送导航历史状态
          mainWindow.webContents.send('web-browser:navigation-state', {
            canGoBack: this.webBrowserWindow.webContents.canGoBack(),
            canGoForward: this.webBrowserWindow.webContents.canGoForward(),
          });

          // 更新已发现的 m3u8 链接的标题（如果标题还是默认值）
          for (const [url, data] of mediaUrls) {
            if (!data.title && currentPageTitle) {
              data.title = currentPageTitle;
              mediaUrls.set(url, data);
              mainWindow.webContents.send('web-browser:m3u8-found', {
                url,
                title: currentPageTitle,
                headers: data.headers,
                pageUrl: currentUrl,
              });
            }
          }
        } catch (error) {
          console.error('[WebBrowser] get page info failed:', error);
        }
      });

      // 监听加载状态
      this.webBrowserWindow.webContents.on('did-start-loading', () => {
        mainWindow.webContents.send('web-browser:loading', { loading: true });
      });

      this.webBrowserWindow.webContents.on('did-stop-loading', () => {
        mainWindow.webContents.send('web-browser:loading', { loading: false });
      });

      // 监听加载错误
      this.webBrowserWindow.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL, isMainFrame) => {
        console.error('[WebBrowser] load failed:', errorCode, errorDescription, validatedURL, 'isMainFrame:', isMainFrame);
        // -3: ERR_NAME_NOT_RESOLVED
        if (isMainFrame && ![-3].includes(errorCode)) {
          mainWindow.webContents.send('web-browser:error', {
            code: errorCode,
            description: errorDescription,
            url: validatedURL,
          });
        }
      });

      // 监听页面崩溃
      this.webBrowserWindow.webContents.on('render-process-gone', (event, details) => {
        console.error('[WebBrowser] render process crashed:', details);
        mainWindow.webContents.send('web-browser:error', {
          code: -1,
          description: `render process crashed: ${details.reason || 'unknown reason'}`,
        });
      });

      // 监听窗口关闭
      this.webBrowserWindow.on('closed', () => {
        this.mainWindow?.webContents?.send('web-browser:closed');
      });

      return this.webBrowserWindow;
    };

    // 初始化创建窗口
    createWebBrowserWindow();

    // 处理 IPC 消息
    ipcMain.on('web-browser:load', (event, url) => {
      console.log('[WebBrowser] load URL:', url);
      const mainWindow = createWebBrowserWindow();
      clearData();
      currentUrl = url;

      // 设置用户代理，模拟真实浏览器
      mainWindow.webContents.setUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');

      mainWindow.loadURL(url).catch((error) => {
        console.error('[WebBrowser] load URL failed:', error);
        mainWindow.webContents.send('web-browser:error', {
          code: -1,
          description: `load failed: ${error.message || 'unknown error'}`,
        });
      });

      mainWindow.show();
      mainWindow.focus();
      if (isDev) mainWindow.webContents.openDevTools();
    });

    ipcMain.on('web-browser:show', () => {
      const mainWindow = createWebBrowserWindow();
      mainWindow.show();
      mainWindow.focus();
    });

    ipcMain.on('web-browser:hide', () => {
      if (this.webBrowserWindow && !this.webBrowserWindow.isDestroyed()) {
        this.webBrowserWindow.hide();
      }
    });

    ipcMain.on('web-browser:stop', () => {
      if (this.webBrowserWindow && !this.webBrowserWindow.isDestroyed()) {
        this.webBrowserWindow.webContents.stop();
      }
    });

    ipcMain.on('web-browser:go-back', () => {
      const wbWindow = createWebBrowserWindow();
      if (wbWindow.webContents.canGoBack()) {
        wbWindow.webContents.goBack();
        // 延迟发送导航状态，等待页面加载
        setTimeout(() => {
          if (wbWindow && !wbWindow.isDestroyed()) {
            mainWindow.webContents.send('web-browser:navigation-state', {
              canGoBack: wbWindow.webContents.canGoBack(),
              canGoForward: wbWindow.webContents.canGoForward(),
            });
          }
        }, 100);
      }
    });

    ipcMain.on('web-browser:go-forward', () => {
      const wbWindow = createWebBrowserWindow();
      if (wbWindow.webContents.canGoForward()) {
        wbWindow.webContents.goForward();
        // 延迟发送导航状态，等待页面加载
        setTimeout(() => {
          if (wbWindow && !wbWindow.isDestroyed()) {
            mainWindow.webContents.send('web-browser:navigation-state', {
              canGoBack: wbWindow.webContents.canGoBack(),
              canGoForward: wbWindow.webContents.canGoForward(),
            });
          }
        }, 100);
      }
    });

    ipcMain.on('web-browser:reload', () => {
      const wbWindow = createWebBrowserWindow();
      wbWindow.webContents.reload();
    });

    ipcMain.on('web-browser:close', () => {
      console.log('web-browser:close', this.webBrowserWindow?.isDestroyed());
      if (this.webBrowserWindow && !this.webBrowserWindow.isDestroyed()) {
        this.webBrowserWindow.close();
      }
    });

    /**
     * 站点 → 会话 Cookie 的规范来源地址。
     *
     * 来自共享站点元数据（与账号库/WebUI 同源）：只读取该站点的 Cookie，
     * 不做「把整个浏览器 Cookie 库导出」的越权读取。
     */
    const SESSION_COOKIE_URLS = Object.fromEntries(Object.entries(ACCOUNT_SITE_META).map(([site, meta]) => [site, meta.url]));

    // 读取内置浏览器会话中的站点 Cookie，供 WebUI 导入到账号库
    ipcMain.on('account:session-cookies', async (event, site) => {
      const target = SESSION_COOKIE_URLS[String(site || '')];
      if (!target) {
        event.reply('account:session-cookies-result', { success: false, error: `unsupported site: ${site}` });
        return;
      }

      try {
        // 与内置浏览器窗口共用同一分区：用户在其中登录后即可导入
        const cookies = await session.fromPartition('web-browser').cookies.get({ url: target });
        const now = Date.now() / 1000;
        const list = cookies
          .filter(cookie => !cookie.expirationDate || cookie.expirationDate > now)
          .map(cookie => ({
            name: cookie.name,
            value: cookie.value,
            domain: cookie.domain,
            path: cookie.path || '/',
            secure: Boolean(cookie.secure),
            expires: cookie.expirationDate ? Math.floor(cookie.expirationDate) : 0,
            httpOnly: Boolean(cookie.httpOnly),
          }));

        event.reply('account:session-cookies-result', { success: true, site, cookies: list });
      } catch (error) {
        console.error('[Main] account:session-cookies failed:', error);
        event.reply('account:session-cookies-result', { success: false, error: error.message || String(error) });
      }
    });

    // 打开文件夹
    ipcMain.on('open-folder', (event, folderPath) => {
      console.log('[Main] open-folder:', folderPath);
      if (!folderPath) {
        event.reply('open-folder-result', { success: false, error: '路径为空' });
        return;
      }
      if (!fs.existsSync(folderPath)) {
        event.reply('open-folder-result', { success: false, error: '目录不存在' });
        return;
      }
      shell.openPath(folderPath).then(result => {
        if (result === '') {
          event.reply('open-folder-result', { success: true });
        } else {
          event.reply('open-folder-result', { success: false, error: `打开失败: ${result}` });
        }
      }).catch(err => {
        event.reply('open-folder-result', { success: false, error: err.message || '打开失败' });
      });
    });
  },
  createTray() {
    const iconImg = nativeImage.createFromPath(config.logo);
    const contextMenu = Menu.buildFromTemplate([
      {
        label: '显示窗口',
        type: 'normal',
        click: () => this.mainWindow.show(),
      },
      {
        label: '隐藏窗口',
        type: 'normal',
        click: () => this.mainWindow.hide(),
      },
      {
        label: '打开调试',
        type: 'normal',
        click: () => {
          [this.mainWindow, this.webBrowserWindow].forEach(win => {
            if (win && !win?.isDestroyed()) {
              win.webContents[win.webContents.isDevToolsOpened() ? 'closeDevTools' : 'openDevTools']()
            }
          });
        },
      },
      {
        type: 'separator',
      },
      {
        label: '更多工具',
        type: 'normal',
        click: () => shell.openExternal('https://tool.lzw.me'),
      },
      {
        type: 'separator',
      },
      {
        label: '重启',
        type: 'normal',
        click: () => {
          this.exit()
          app.relaunch()
        }
      },
      {
        label: '退出',
        type: 'normal',
        click: () => {
          this.exit();
        },
      },
    ]);

    const tray = new Tray(iconImg.resize({ width: 20, height: 20 }));
    tray.setTitle(config.title);
    tray.setToolTip(config.title);
    tray.on('double-click', () => {
      if (this.mainWindow) {
        this.mainWindow[this.mainWindow.isVisible() ? 'hide' : 'show']();
      } else {
        this.createMainWindow();
      }
    });
    tray.setContextMenu(contextMenu);
    this.tray = tray;
    return tray;
  },
  initEvents() {
    app.on('ready', async () => {
      this.mainWindow = await this.createMainWindow();
      this.tray = this.createTray();
    });

    // quit application when all windows are closed
    app.on('window-all-closed', () => {
      // on macOS it is common for applications to stay open until the user explicitly quits
      if (process.platform !== 'darwin') {
        this.exit();
      }
    });

    // on macOS it is common to re-create a window even after all windows have been closed
    app.on('activate', () => (this.mainWindow ? this.mainWindow.show() : this.createMainWindow()));

    let firstHide = false;
    ipcMain.on('hide-windows', () => {
      if (this.mainWindow != null) {
        this.mainWindow.hide();

        if (firstHide && this.tray) {
          this.tray.displayBalloon({ title: '提示', content: '我隐藏到这里了哦，双击我显示主窗口！' });
          firstHide = false;
        }
      }
    });
  },
  exit() {
    this.tray?.destroy();
    this.mainWindow?.destroy();
    this.webBrowserWindow?.destroy();
    setTimeout(() => app.quit(), 1000);
  },
  init() {
  },
  start() {
    this.init();
    this.initEvents();

    // 多开检测、聚焦当前窗口
    const isFirstInstance = app.requestSingleInstanceLock()
    if (!isFirstInstance) {
      app.quit();
    } else {
      app.on('second-instance', () => {
        if (this.mainWindow) {
          if (this.mainWindow.isMinimized()) this.mainWindow.restore();
          this.mainWindow.focus();
        }
      });
    }
  },
};

T.start();
