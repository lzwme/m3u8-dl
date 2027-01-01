import { resolve } from 'node:path';
import { type PackageJson, readJsonFileSync } from '@lzwme/fe-utils';
import { program } from 'commander';
import { cyanBright } from 'console-log-colors';
import { resolveCliAccounts } from './cli-account.js';
import { getCacheDir } from './lib/base-dir.js';
import { readBrowserCookies } from './lib/browser-cookies.js';
import { sanitizeOptionsForLog } from './lib/credentials';
import { detectLanguage, getLang, type Locale, normalizeLang, setLanguage, t } from './lib/i18n.js';
import { logger } from './lib/utils.js';
import { VideoSerachAndDL } from './lib/video-search.js';
import { m3u8BatchDownload } from './m3u8-batch-download';
import { ACCOUNT_SITE_DOMAINS, ACCOUNT_SITE_URLS, CredentialsManager } from './server/credentials-manager.js';
import type { AccountSite, MediaLibraryOptions } from './types/contract.js';
import type { CliOptions } from './types/m3u8';
import { VideoParser } from './video-parser/index.js';

const pkg = readJsonFileSync<PackageJson>(resolve(__dirname, '../package.json'));

/** CLI 与服务端共用同一份账号库（`<cacheDir>/accounts.json`） */
function createCredentialsManager() {
  const manager = new CredentialsManager(resolve(getCacheDir(), 'accounts.json'));
  manager.load();
  return manager;
}

process.on('unhandledRejection', r => {
  console.error(r);
  const lang = getLang();
  logger.info(`[${t('common.exit', lang)}][unhandledRejection]`, (r as Error).message);
  process.exit();
});

process.on('SIGINT', signal => {
  const lang = getLang();
  logger.info(`[SIGINT]${t('common.exit', lang)}`, signal);
  process.exit();
});

// Initialize language before building help text, honoring --lang even when --help is used
function getInitialLang(argv: string[]): Locale {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--lang=')) {
      const lang = normalizeLang(arg.slice('--lang='.length));
      if (lang) return lang;
    } else if (arg === '--lang' && argv[i + 1] && !argv[i + 1].startsWith('-')) {
      const lang = normalizeLang(argv[i + 1]);
      if (lang) return lang;
    }
  }
  return detectLanguage();
}

const initialLang = getInitialLang(process.argv.slice(2));
setLanguage(initialLang);

program
  .version(pkg.version, '-v, --version')
  .description(cyanBright(pkg.description))
  .argument('<m3u8Urls...>', t('cli.command.download.description', initialLang))
  .option('--silent', t('cli.option.silent', initialLang))
  .option('--debug', t('cli.option.debug', initialLang))
  .option('-f, --filename <name>', t('cli.option.filename', initialLang))
  .option('-n, --thread-num <number>', t('cli.option.threadNum', initialLang))
  .option('--max-speed <speed>', t('cli.option.maxSpeed', initialLang))
  .option('--quality <quality>', t('cli.option.quality', initialLang))
  .option('--audio-track <name>', t('cli.option.audioTrack', initialLang))
  .option('--subtitle <name>', t('cli.option.subtitle', initialLang))
  .option('--embed-subtitle', t('cli.option.embedSubtitle', initialLang))
  .option('--live', t('cli.option.live', initialLang))
  .option('--live-duration <seconds>', t('cli.option.liveDuration', initialLang))
  .option('--series <name>', t('cli.option.series', initialLang))
  .option('--season <number>', t('cli.option.season', initialLang))
  .option('--episode <number>', t('cli.option.episode', initialLang))
  .option('--episode-title <title>', t('cli.option.episodeTitle', initialLang))
  .option('--name-template <template>', t('cli.option.nameTemplate', initialLang))
  .option('--nfo', t('cli.option.nfo', initialLang))
  .option('--plot <text>', t('cli.option.plot', initialLang))
  .option('--year <year>', t('cli.option.year', initialLang))
  .option('--cover <url>', t('cli.option.cover', initialLang))
  .option('--author <name>', t('cli.option.author', initialLang))
  .option('-F, --force', t('cli.option.force', initialLang))
  .option('--max-failed-ratio <ratio>', t('cli.option.maxFailedRatio', initialLang))
  .option('--no-progress', t('cli.option.noProgress', initialLang))
  .option('-p, --play', t('cli.option.play', initialLang))
  .option('-C, --cache-dir <dirpath>', t('cli.option.cacheDir', initialLang))
  .option('-S, --save-dir <dirpath>', t('cli.option.saveDir', initialLang))
  .option('--no-del-cache', t('cli.option.noDelCache', initialLang))
  .option('--no-convert', t('cli.option.noConvert', initialLang))
  .option('--ffmpeg-path <path>', t('cli.option.ffmpegPath', initialLang))
  .option('--ytdlp-path <path>', t('cli.option.ytDlpPath', initialLang))
  .option('--bilibili-pages <pages>', t('cli.option.bilibiliPages', initialLang))
  .option('--download-backend <backend>', t('cli.option.downloadBackend', initialLang))
  .option('--aria2-rpc-url <url>', t('cli.option.aria2RpcUrl', initialLang))
  .option('--aria2-secret <secret>', t('cli.option.aria2Secret', initialLang))
  .option('--parser-plugin <paths...>', t('cli.option.parserPlugin', initialLang))
  .option('-H, --headers <headers>', t('cli.option.headers', initialLang))
  .option('--account <id|site>', t('cli.option.account', initialLang))
  .option('-T, --type <type>', t('cli.option.type', initialLang))
  .option('-I, --ignore-segments <time-segments>', t('cli.option.ignoreSegments', initialLang))
  .option('--no-filter-ads', t('cli.option.noFilterAds', initialLang))
  .option('--lang <lang>', t('cli.option.lang', initialLang))
  .action(async (urls: string[]) => {
    const options = getOptions();
    logger.debug(urls, sanitizeOptionsForLog(options));
    if (options.progress != null) options.showProgress = options.progress;
    delete options.progress;

    if (urls.length > 0) {
      // 显式 --account 用指定账号；未指定时逐 URL 按域名匹配账号库默认/最近更新账号
      const accountRef = (options as CliOptions & { account?: string }).account;
      const resolved = resolveCliAccounts(createCredentialsManager(), urls, accountRef);
      if (resolved.explicitNotFound) {
        logger.error(t('account.error.notFound', getLang(options.lang)));
        process.exit(1);
      }
      // 登录态已过期等告警必须可见，避免用户误以为画质本来如此
      resolved.warnings.forEach(warning => logger.warn(warning));
      if (resolved.accountId) options.accountId = resolved.accountId;
      if (resolved.cookies) options.cookies = resolved.cookies;
      delete (options as CliOptions & { account?: string }).account;

      await m3u8BatchDownload(urls, options).then(r => process.exit(r ? 0 : 1));
    } else program.help();
  });

program
  .command('server')
  .description(t('cli.command.server.description', initialLang))
  .option('-P, --port <port>', t('cli.option.port', initialLang))
  .option('-t, --token <token>', t('cli.option.token', initialLang))
  .option('-H, --host <host>', t('cli.option.host', initialLang))
  .option('--lang <lang>', t('cli.option.lang', initialLang))
  .action((options: { port?: number; token?: string; host?: string; debug?: boolean; cacheDir?: string }) => {
    const opts = getOptions();
    if (opts.debug) options.debug = true;
    if (opts.cacheDir) options.cacheDir = opts.cacheDir;
    logger.debug('[cli][server]', sanitizeOptionsForLog(opts), sanitizeOptionsForLog(options));

    import('./server/download-server.js')
      .then(m => {
        new m.DLServer(options);
      })
      .catch((error: Error) => {
        const message = error?.message || '';
        const lang = getLang();
        // express / ws 为可选依赖（仅在库模式下不引入，避免安装体积过大），
        // 服务模式需要用户自行安装
        if (/Cannot find module|Could not find|ERR_MODULE_NOT_FOUND/i.test(message)) {
          logger.error(t('cli.server.missingDependency', lang), message);
          logger.warn(t('cli.server.missingDependencyHint', lang));
        } else {
          logger.error(t('cli.server.startFailed', lang), message);
        }
        process.exit(1);
      });
  });

program
  .command('search [keyword]')
  .alias('s')
  .option('-u,--url <api...>', t('cli.option.url', initialLang))
  .option('-d, --apidir <dirpath>', t('cli.option.apidir', initialLang))
  .option('--lang <lang>', t('cli.option.lang', initialLang))
  // .option('-R,--remote-config-url <url>', '自定义远程配置加载地址。默认从主仓库配置读取')
  .description(t('cli.command.search.description', initialLang))
  .action(async (keyword, options: { url?: string[]; remoteConfigUrl?: string }) => {
    await VideoSerachAndDL(keyword, options, getOptions());
  });

program
  .command('info <url>')
  .description(t('cli.command.info.description', initialLang))
  .option('--lang <lang>', t('cli.option.lang', initialLang))
  .action(async (url: string) => {
    const lang = getOptions().lang;
    logger.info(t('cli.info.parsing', lang), url);
    const result = await VideoParser.parse(url);
    console.log(JSON.stringify(result, null, 2));
    process.exit();
  });

program
  .command('account [action]')
  .description(t('cli.command.account.description', initialLang))
  .option('--site <site>', t('cli.option.accountSite', initialLang))
  .option('--cookie <cookie>', t('cli.option.accountCookie', initialLang))
  .option('--from-browser [browser]', t('cli.option.accountFromBrowser', initialLang))
  .option('--label <label>', t('cli.option.accountLabel', initialLang))
  .option('--id <id>', t('cli.option.accountId', initialLang))
  .option('--off', t('cli.option.accountOff', initialLang))
  .option('--lang <lang>', t('cli.option.lang', initialLang))
  .action(
    async (
      action: string | undefined,
      options: {
        site?: string;
        cookie?: string;
        fromBrowser?: string | boolean;
        label?: string;
        id?: string;
        off?: boolean;
        lang?: string;
      }
    ) => {
      const lang = getLang(options.lang);
      if (options.lang) setLanguage(lang);
      const manager = createCredentialsManager();
      const verb = action || 'list';

      try {
        switch (verb) {
          case 'list':
            // 只输出脱敏后的账号信息，不含 Cookie 明文
            console.log(JSON.stringify(manager.list(), null, 2));
            break;
          case 'add': {
            const site = options.site as AccountSite;
            // --from-browser 走 yt-dlp 读取本机浏览器会话；否则使用粘贴的 Cookie 文本
            const cookies = options.fromBrowser
              ? await readBrowserCookies({
                  browser: typeof options.fromBrowser === 'string' ? options.fromBrowser : 'chrome',
                  url: ACCOUNT_SITE_URLS[site],
                  domain: ACCOUNT_SITE_DOMAINS[site],
                })
              : undefined;

            const profile = await manager.upsert({
              id: options.id,
              site,
              cookie: options.cookie,
              cookies,
              label: options.label,
            });
            logger.info(t('account.success.saved', lang), profile.label, profile.status);
            break;
          }
          case 'remove': {
            const removed = await manager.remove(options.id || '');
            if (!removed) {
              logger.error(t('account.error.notFound', lang));
              process.exit(1);
            }
            logger.info(t('account.success.removed', lang));
            break;
          }
          case 'check': {
            const profile = await manager.check(options.id || '');
            logger.info(t('account.success.checked', lang), profile.label, profile.status);
            break;
          }
          case 'default': {
            // 不带 --id 时只列出各站点当前的默认账号
            if (!options.id) {
              console.log(
                JSON.stringify(
                  manager.list().filter(item => item.isDefault),
                  null,
                  2
                )
              );
              break;
            }

            const profile = await manager.setDefault(options.id, !options.off);
            logger.info(t('account.success.defaultUpdated', lang), profile.label, profile.site);
            break;
          }
          default:
            logger.error(t('cli.account.unknownAction', lang), verb);
            process.exit(1);
        }
      } catch (error) {
        logger.error((error as Error).message);
        process.exit(1);
      }

      process.exit(0);
    }
  );

program.hook('preAction', async () => {
  const options = program.opts<CliOptions>();
  const results = await VideoParser.loadPlugins(options.parserPlugin || []);
  const lang = getLang(options.lang);
  for (const result of results) {
    if (result.loaded) logger.debug(t('parser.plugin.loaded', lang, { name: result.name, specifier: result.specifier }));
    else logger.error(t('parser.plugin.loadFailed', lang, { specifier: result.specifier, error: result.error }));
  }
});

program.parse(process.argv);

function getOptions() {
  const options = program.opts<CliOptions & MediaLibraryOptions & { nameTemplate?: string; lang?: string }>();
  delete options.parserPlugin;

  // Set global language if specified
  if (options.lang) {
    setLanguage(getLang(options.lang));
  }

  if (options.debug) {
    logger.updateOptions({ levelType: 'debug' });
  } else if (options.silent) {
    logger.updateOptions({ levelType: 'silent' });
    options.progress = false;
  }

  const { series, season, episode, episodeTitle, nameTemplate, nfo, plot, year, cover, author } = options;
  const library: MediaLibraryOptions = {
    series,
    season: season == null ? undefined : Number(season),
    episode: episode == null ? undefined : Number(episode),
    episodeTitle,
    template: nameTemplate,
    nfo,
    plot,
    year: year == null ? undefined : Number(year),
    cover,
    author,
  };
  if (Object.values(library).some(value => value !== undefined)) options.library = library;
  for (const key of ['series', 'season', 'episode', 'episodeTitle', 'nameTemplate', 'nfo', 'plot', 'year', 'cover', 'author']) {
    delete (options as unknown as Record<string, unknown>)[key];
  }

  return options;
}
