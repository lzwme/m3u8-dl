const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { build, Platform } = require('electron-builder');
const { assign, mkdirp, rmrf, readJsonFileSync } = require('@lzwme/fe-utils');
const glob = require('fast-glob');
const argv = require('minimist')(process.argv.slice(2));

const isCI = argv.ci || process.env.GITHUB_CI;
const baseDir = path.resolve(__dirname, '../');
const rootDir = path.resolve(baseDir, '../..');
const appBuildDir = path.resolve(baseDir, 'dist/app-build-tmp');
const rootPkg = readJsonFileSync(path.resolve(rootDir, 'package.json'));
const appPkg = readJsonFileSync(path.resolve(baseDir, './package.json'));

const T = {
  prepare() {
    appPkg.version = rootPkg.version;

    const distPkg = assign({
      dependencies: {
        "global-agent": "^4.1.8",
        ...rootPkg.dependencies,
      },
    }, appPkg);

    delete distPkg.devDependencies;
    delete distPkg.dependencies.commander;
    delete distPkg.dependencies.enquirer;

    // if (isCI) rmrf(appBuildDir);
    mkdirp(appBuildDir);
    fs.writeFileSync(path.resolve(appBuildDir, 'package.json'), JSON.stringify(distPkg, null, 2));
    fs.cpSync(path.resolve(baseDir, 'src'), path.resolve(appBuildDir, 'src'), { recursive: true, force: true });

    execSync(`npm install --omit dev`, { stdio: 'inherit', cwd: appBuildDir });

    // node_modules 清理
    // let total = 0;
    // const ignores = [
    //   '**/*.md',
    //   '**/*.d.ts',
    //   '**/*/{LICENSE,LICENSE.txt,license,tsconfig.json}',
    //   '**/{example,test,.github,esm,es,.idea}/**',
    //   '**/*/tsconfig*.json',
    //   '**/vhs-utils/src/**',
    //   '**/*/.{eslintrc,prettierrc,editorconfig,nycrc,jshintrc,npmignore,travis.yml}',
    // ];
    // glob
    //   .sync(ignores, { cwd: path.resolve(appBuildDir, 'node_modules'), absolute: true, dot: true })
    //   .forEach(filepath => rmrf(filepath) & total++);

    // console.log('node_modules 清理完成，共清理文件：', total);

    // 下载 CDN 静态资源到本地（用于 electron 构建）
    console.log('[electron]下载 CDN 静态资源...');
    try {
      execSync(`node ${path.resolve(rootDir, 'scripts/download-cdn-resources.js')}`, {
        stdio: 'inherit',
        cwd: rootDir,
      });
    } catch (error) {
      console.warn('[electron]CDN 资源下载失败，继续构建:', error.message);
    }
  },
  async start() {
    const startTime = Date.now();
    this.prepare();

    const platform = (argv.mac || process.platform === 'darwin') ? Platform.MAC : (argv.win || process.platform === 'win32') ? Platform.WINDOWS : (argv.linux ? Platform.LINUX : Platform.WINDOWS);
    const r = await build({
      // electron-builder 会以 projectDir 的 package.json 作为依赖收集的根，
      // 必须指向 prepare() 生成的临时目录，否则从根包补齐的依赖（如 @lzwme/fe-utils）会被当作非生产依赖裁掉。
      projectDir: appBuildDir,
      targets: platform.createTarget(),
      // 发布动作统一交给 GitHub Actions(.github/workflows/release.yml) 中的 ncipollo/release-action（draft）处理。
      // 禁用 electron-builder 自身的发布：避免 git tag 场景下触发隐式发布，与 workflow 的草稿发布冲突
      // （无 GH_TOKEN 时还会直接抛 "GitHub Personal Access Token is not set"）。
      publish: 'never',
      config: {
        productName: 'M3U8-DL',
        executableName: 'm3u8-dl',
        buildVersion: rootPkg.version,
        appId: 'cn.lzwme.m3u8dl',
        artifactName: '${productName}-${os}_${arch}-${version}.${ext}',
        electronVersion: appPkg.devDependencies.electron,
        copyright: `Copyright © ${new Date().getFullYear()} \${author}`,
        compression: 'maximum',
        electronDownload: {
          mirror:
            process.env.ELECTRON_MIRROR ||
            process.env.npm_config_ELECTRON_MIRROR ||
            process.env.npm_config_electron_mirror ||
            (isCI ? undefined : 'https://npmmirror.com/mirrors/electron/'),
        },
        directories: {
          output: path.resolve(baseDir, 'dist/app'),
          buildResources: path.resolve(baseDir, 'build'),
        },
        files: [
          '**\/*',
           '!**/*.[mM][dD]',
          '!**/*.map',
          '!**/*/tsconfig*.json',
          '!**/{LICENSE,LICENSE.txt,license,tsconfig.json}',
          '!**/{example,test,.github,esm,es,.idea}/**',
          '!**/vhs-utils/src/**',
          '!**/*/.{eslintrc,prettierrc,editorconfig,nycrc,jshintrc,npmignore,travis.yml}',
          {
            from: path.resolve(rootDir, 'client'),
            to: 'client',
          },
          {
            from: path.resolve(rootDir, 'cjs'),
            to: 'cjs',
            filter: ['**/*', '!**/*.map', '!**/*.d.ts'],
          },
        ],
        // extraResources: [],
        asar: true,
        win: {
          target: [
            {
              target: 'nsis',
            },
            {
              target: '7z',
              arch: ['x64', 'arm64'],
            },
          ],
          // extraResources: ['../../cjs', '../../client'],
          // icon: path.resolve(rootDir, 'client/logo.png'),
          icon: path.resolve(baseDir, 'build/icon/logo.ico'),
          verifyUpdateCodeSignature: false,
        },
        dmg: {
          sign: false,
          window: {
            width: 540,
            height: 380,
          },
          contents: [
            {
              x: 410,
              y: 230,
              type: 'link',
              path: '/Applications',
            },
            {
              x: 130,
              y: 230,
              type: 'file',
            },
          ],
        },
        mac: {
          sign: false,
          forceCodeSigning: false,
          gatekeeperAssess: false,
          hardenedRuntime: true,
          appId: 'cn.lzwme.m3u8dl-mac',
          category: 'public.app-category.productivity',
          target: [
            // CI 下不产出 7z 压缩包：在 GitHub CI（单 job 串行双架构）下会显著拖长构建时长
            isCI ? null : {
              target: '7z',
              arch: ['x64', 'arm64'],
            },
            {
              target: 'dmg',
              arch: ['x64', 'arm64'], // 'universal' -- ffmpeg-static 不兼容
            },
          ].filter(Boolean),
          icon: path.resolve(baseDir, 'build/icon/logo.icns'),
        },
        nsis: {
          perMachine: true,
          oneClick: false,
          allowToChangeInstallationDirectory: true,
          installerIcon: path.resolve(baseDir, 'build/icon/logo.ico'),
          uninstallerIcon: path.resolve(baseDir, 'build/icon/logo.ico'),
          installerHeaderIcon: path.resolve(baseDir, 'build/icon/logo.ico'),
          shortcutName: 'M3U8-DL',
          allowElevation: true,
          createDesktopShortcut: true,
          createStartMenuShortcut: true,
          differentialPackage: true,
        },
        appImage: {
          category: 'public.app-category.productivity',
        },
        linux: {
          target: [
            { target: 'AppImage', arch: ['x64', 'arm64'] },
            { target: 'deb', arch: ['x64', 'arm64'] }
          ],
          maintainer: 'renxia <l@lzw.me>',
          category: 'Utility',
        },
        afterPack: async context => {
          // 删除不必要的语言
          const localeDir = path.resolve(context.appOutDir, 'locales');
          if (fs.existsSync(localeDir)) {
            fs.readdirSync(localeDir).forEach(file => {
              if (!file.startsWith('zh-CN')) fs.unlinkSync(path.resolve(localeDir, file)); // !file.startsWith('en') &&
            });
          }
        },
      },
    });

    console.log(`[electron]build done! Total time: ${((Date.now() - startTime) / 60_000).toFixed(2) } min`, r);
  },
};

T.start();
