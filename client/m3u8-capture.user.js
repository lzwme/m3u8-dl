// ==UserScript==
// @name         [M3U8-DL]媒体链接抓取器
// @namespace    https://github.com/lzwme/m3u8-dl
// @homepage     https://m3u8-player.lzw.me/download.html
// @supportURL   https://github.com/lzwme/m3u8-dl/issues
// @icon         https://gh-proxy.org/raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/packages/frontend/public/logo.png
// @version      1.1.1
// @description  自动抓取网页中的多种媒体链接（m3u8、mp4、mkv、avi、mov、音频等），支持筛选批量、跳转或 POST 直传到 m3u8-dl WebUI，以及一键导入站点登录态
// @author       lzw
// @updateURL    https://gh-proxy.org/raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js
// @downloadURL  https://raw.githubusercontent.com/lzwme/m3u8-dl/refs/heads/main/client/m3u8-capture.user.js
// @match        *://*/*
// @grant        GM_addElement
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_getResourceText
// @grant        GM_cookie
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @connect      *
// @resource     SwalJS   https://s4.zstatic.net/ajax/libs/sweetalert2/11.16.1/sweetalert2.min.js
// @resource     SwalCSS  https://s4.zstatic.net/ajax/libs/sweetalert2/11.16.1/sweetalert2.css
// @resource     TailwindCSS  https://s4.zstatic.net/ajax/libs/tailwindcss/2.2.19/tailwind.min.css
// @run-at       document-start
// ==/UserScript==

(function(){function Rt(e={},t={}){const n=Object.keys(e),o=Object.keys(t);return n.length===o.length&&n.every(r=>e[r]===t[r])}function At(e,t){return e?e.url!==t.url||e.title!==t.title||e.type!==t.type||!Rt(e.headers,t.headers):!0}var Nn=1,It="2027-01-01",Pt=[{host:"bilibili.com",titleSelectors:["h1.video-title",".video-title","h1[title]"],titleStripPatterns:["_哔哩哔哩_bilibili$","哔哩哔哩_bilibili$"]},{host:"youtube.com",titleSelectors:["h1.ytd-watch-metadata yt-formatted-string","h1.title"],titleStripPatterns:["\\s*-\\s*YouTube$"]},{host:"douyin.com",titleSelectors:['[data-e2e="video-desc"]',"h1"]},{host:"weibo.com",titleSelectors:[".detail_wbtext","h1"]}],Ht={version:1,updatedAt:It,rules:Pt};function Pe(e){return!!e&&typeof e=="object"&&!Array.isArray(e)}function K(e,t){if(!Array.isArray(e))return[];const n=[];for(const o of e){if(typeof o!="string")continue;const r=o.trim();r&&(t&&!t(r)||n.includes(r)||n.push(r))}return n}function Z(e){try{return new RegExp(e),!0}catch{return!1}}function Wt(e){if(!Pe(e))return null;const t=typeof e.host=="string"?e.host.trim().toLowerCase():"";if(!t||t.startsWith("/")&&t.endsWith("/")&&!Z(t.slice(1,-1)))return null;const n={host:t},o=K(e.titleSelectors);o.length&&(n.titleSelectors=o);const r=K(e.titleStripPatterns,Z);r.length&&(n.titleStripPatterns=r);const i=K(e.mediaUrlPatterns,Z);i.length&&(n.mediaUrlPatterns=i);const c=K(e.mediaExts,u=>/^[a-z0-9]+$/i.test(u)).map(u=>u.toLowerCase());c.length&&(n.mediaExts=c);const l=K(e.excludeUrlPatterns,Z);return l.length&&(n.excludeUrlPatterns=l),n}function ce(e){if(!Pe(e))return{version:0,rules:[]};const t=Number(e.version),n=[],o=new Set;if(Array.isArray(e.rules))for(const r of e.rules){const i=Wt(r);!i||o.has(i.host)||(o.add(i.host),n.push(i))}return{version:Number.isFinite(t)&&t>0?Math.floor(t):0,updatedAt:typeof e.updatedAt=="string"?e.updatedAt:void 0,rules:n}}function He(e,t){const n=new Map;for(const o of e.rules)n.set(o.host,o);for(const o of t.rules)n.set(o.host,o);return{version:Math.max(e.version,t.version),updatedAt:t.updatedAt||e.updatedAt,rules:[...n.values()]}}function Bt(e,t){const n=t.toLowerCase();if(e.host.startsWith("/")&&e.host.endsWith("/")&&e.host.length>2)try{return new RegExp(e.host.slice(1,-1),"i").test(n)}catch{return!1}return n===e.host||n.endsWith(`.${e.host}`)}function Ot(e,t){return e.rules.find(n=>Bt(n,t))}var We="m3u8_capture_webui_url",Be="m3u8_capture_webui_token",Oe="m3u8_capture_exclude_urls",qe="m3u8_capture_panel_pos",Fe="m3u8_capture_panel_visible",Ge="m3u8_capture_media_ext_list",ze="m3u8_capture_auto_start",De="m3u8_capture_title_replace_rules",Ne="m3u8_capture_auto_close_webui",Ve="m3u8_capture_capture_headers",je="m3u8_capture_post_download",Ye="m3u8_capture_site_rules",qt=["m3u8","mp4","mkv","avi","mov","wmv","flv","webm","m4v","m3u","m4a","aac","flac","ape","mp3","wav","ogg","wma"],Ft=["localhost:6600","/example.com/","lzw.me","doubleclick.net"],Gt=/^en/i.test(navigator.language||"")?"en":"zh-CN",Ke={"zh-CN":{"ui.panelTitle":"媒体链接抓取器","ui.toggleHint":"打开媒体链接抓取面板","ui.btnSelect":"切换多选模式","ui.btnAccount":"导入登录态到 WebUI","ui.btnSettings":"设置","ui.btnHide":"隐藏","ui.btnClear":"清空","ui.searchPlaceholder":"搜索标题或链接...","ui.allTypes":"全部类型","ui.selected":"已选 {count} 项","ui.selectAll":"全选","ui.deselectAll":"取消全选","ui.batchDownload":"批量下载","ui.deleteSelected":"删除","ui.unnamed":"未命名媒体","ui.removeItem":"移除此条","ui.download":"跳转下载","ui.addToQueue":"加入下载","ui.preview":"预览","ui.copy":"复制","ui.copied":"已复制","ui.copyFailed":"复制失败","ui.copyManually":"请手动复制链接","ui.emptyTitle":"暂无媒体链接","ui.emptyHint":"浏览网页时会自动抓取；若未抓到，请检查媒体扩展名、排除规则或等待页面加载完成","ui.noMatchTitle":"没有匹配的链接","ui.noMatchHint":"请尝试调整搜索关键词或类型筛选条件","ui.clearTitle":"确认清空","ui.clearText":"确定要清空所有媒体链接吗？","ui.ok":"确定","ui.cancel":"取消","ui.gotIt":"知道了","ui.batchJumpHint":"批量下载需要 POST 直传模式","ui.batchJumpText":"跳转模式会为每个链接打开一个 WebUI 标签页；请在设置中将下载方式切换为「POST 直传」后使用批量下载。","ui.submitted":"已加入下载队列（{count}）","ui.partialFailed":"部分提交失败（{failed}/{total}）","ui.moreFailed":"另有 {count} 条失败","ui.retryFailed":"重试失败项","ui.submitFailed":"提交失败","ui.savedCopiedTitle":"链接已复制","ui.savedCopiedText":"由于 iframe 限制，链接已复制到剪贴板","ui.cannotCopyTitle":"无法复制链接","ui.cannotCopyText":"由于 iframe 限制，请手动复制并打开","ui.openManually":"请手动打开","ui.unknownError":"未知错误","settings.title":"设置","settings.groupConnection":"连接与鉴权","settings.groupCapture":"抓取与标题","settings.groupDownload":"下载行为","settings.webuiUrl":"WebUI 地址","settings.testConnection":"测试连接","settings.testing":"检测中...","settings.retest":"重新测试","settings.webuiToken":"WebUI 访问密码（可选）","settings.webuiTokenPlaceholder":"对应 m3u8dl server -t <token>","settings.webuiTokenHint":"仅在 WebUI 设置了访问密码时需要；仅保存在脚本自身存储中","settings.mediaExt":"媒体扩展名（逗号或换行分隔）","settings.mediaExtPlaceholder":"例如：m3u8, mp4, mkv, avi, mov, wmv, flv, webm","settings.mediaExtHint":"支持的媒体文件扩展名，将用于识别和抓取媒体链接","settings.excludeUrls":"排除网址规则（每行一个，支持 /正则/）","settings.excludePlaceholder":"例如：localhost:6600、/example.com/、127.0.0.1","settings.excludeHint":"匹配的网址将不展示面板且不抓取媒体链接","settings.titleRules":"标题内容替换规则（正则，逗号分隔）","settings.titleRulesPlaceholder":"例如：/\\[.*?\\]//g, /第.*?话//g","settings.titleRulesHint":"在获取标题后应用替换。支持 /pattern/flags 或纯文本","settings.titlePriority":"标题来源优先级：书名号《作品名》 > 页面 h1 / og:title > 页面标题（自动去掉站点名后缀），并自动补齐「第N集」等剧集信息","settings.autoStart":"自动开始下载","settings.autoStartHint":"启用后，跳转到下载页面时将自动触发开始下载（延迟 1 秒）","settings.autoClose":"开始下载后自动关闭 WebUI 页面","settings.autoCloseHint":"仅当「自动开始下载」开启时有效","settings.captureHeaders":"携带请求 header","settings.captureHeadersHint":"启用后，下载时会携带捕获到的请求头（含 Referer、Cookie、Authorization 等，仅剔除传输噪音头），提高防盗链与认证场景成功率；账号库 Cookie 仍按站点域自动注入","settings.downloadMode":"下载方式","settings.modeJump":"跳转 WebUI（默认，打开新建下载弹窗）","settings.modePost":"POST 直传（静默入队，不打开新标签页）","settings.modeHint":"POST 模式通过脚本直接提交任务并显示结果，支持只重试失败项；登录态由捕获头与账号库 Cookie（按站点域注入）共同提供","settings.save":"保存","settings.saved":"设置已保存","settings.savedCount":"已保存 {count} 个媒体扩展名类型","settings.savedRules":"已设置 {count} 个标题替换规则","settings.savedAutoClose":"已启用自动关闭 WebUI 页面","settings.saveFailed":"保存失败","settings.invalidUrl":"WebUI 地址不能为空","settings.invalidExt":"媒体扩展名列表不能为空","settings.invalidExtFormat":"媒体扩展名列表格式错误","account.siteBilibili":"B 站","account.siteWeibo":"微博","account.siteDouyin":"抖音","account.title":"导入登录态到 WebUI","account.currentSite":"当前站点：{site}","account.unsupportedSite":"不支持（仅 B 站 / 微博 / 抖音）","account.targetWebui":"目标 WebUI：{url}","account.privacyHint":"将读取当前站点生效的 Cookie 并提交到账号库；Cookie 只在内存中流转，不会写入页面存储。","account.httpOnlyHint":"Tampermonkey：设置 → 高级 → 安全 → 「允许脚本访问 cookies」；Violentmonkey ≥ 2.35.1：扩展设置 → 高级 + 本脚本设置 → 「允许 GM_cookie 访问 HTTP-only cookies」。","account.import":"导入","account.imported":"导入成功","account.importFailed":"导入失败","account.importedMessage":"已导入账号「{label}」，共 {count} 个 Cookie","account.incompleteHint":"未包含 HttpOnly Cookie，登录态可能不完整。{hint}","account.noCookie":"未读取到 {site} 的 Cookie，请先在浏览器中登录{error}","account.siteUnsupported":"当前站点不支持账号导入（仅支持 B 站 / 微博 / 抖音）","account.tokenRequired":"WebUI 需要访问密码，请在设置中填写 token","account.badResponse":"WebUI 返回了无法解析的内容（HTTP {status}）","account.webuiRequestFailed":"WebUI 请求失败","account.importFailedWithStatus":"导入失败（HTTP {status}）","webui.connectFailed":"无法连接 WebUI，请检查设置中的地址","webui.timeout":"WebUI 请求超时","webui.submitted":"已加入下载队列","webui.tokenRequired":"WebUI 需要访问密码，请在设置中填写 token","webui.submitFailed":"提交失败（HTTP {status}）","webui.genericSubmitFailed":"提交失败","webui.badResponse":"WebUI 响应格式异常","webui.connected":"连接成功","webui.connectError":"连接失败","webui.httpError":"WebUI 返回异常（HTTP {status}）","webui.tokenPartial":"地址可达，但 WebUI 需要访问密码，请在设置中填写 token","cookies.unknownError":"未知错误","cookies.apiUnavailable":"GM_cookie.list 不可用","cookies.timeout":"GM_cookie 响应超时","cookies.noSiteCookie":"未读取到该站点的 Cookie","cookies.gmUnavailable":"GM_cookie 不可用","main.menuImport":"导入登录态到 WebUI"},en:{"ui.panelTitle":"Media Link Capture","ui.toggleHint":"Open the media link capture panel","ui.btnSelect":"Toggle multi-select mode","ui.btnAccount":"Import login state to WebUI","ui.btnSettings":"Settings","ui.btnHide":"Hide","ui.btnClear":"Clear","ui.searchPlaceholder":"Search title or URL...","ui.allTypes":"All types","ui.selected":"{count} selected","ui.selectAll":"Select all","ui.deselectAll":"Deselect all","ui.batchDownload":"Batch download","ui.deleteSelected":"Delete","ui.unnamed":"Untitled media","ui.removeItem":"Remove this item","ui.download":"Open WebUI","ui.addToQueue":"Add to queue","ui.preview":"Preview","ui.copy":"Copy","ui.copied":"Copied","ui.copyFailed":"Copy failed","ui.copyManually":"Please copy the link manually","ui.emptyTitle":"No media links yet","ui.emptyHint":"Links are captured automatically while browsing. If none appear, check media extensions, exclude rules, or wait for the page to load","ui.noMatchTitle":"No matching links","ui.noMatchHint":"Try adjusting the search keywords or type filter","ui.clearTitle":"Confirm clear","ui.clearText":"Remove all captured media links?","ui.ok":"OK","ui.cancel":"Cancel","ui.gotIt":"Got it","ui.batchJumpHint":"Batch download requires POST mode","ui.batchJumpText":'Jump mode opens one WebUI tab per link. Switch the download method to "POST direct" in Settings to use batch download.',"ui.submitted":"Added to download queue ({count})","ui.partialFailed":"Some submissions failed ({failed}/{total})","ui.moreFailed":"{count} more failed","ui.retryFailed":"Retry failed","ui.submitFailed":"Submission failed","ui.savedCopiedTitle":"Link copied","ui.savedCopiedText":"Due to iframe restrictions, the link was copied to the clipboard","ui.cannotCopyTitle":"Cannot copy link","ui.cannotCopyText":"Due to iframe restrictions, please copy and open manually","ui.openManually":"Please open manually","ui.unknownError":"Unknown error","settings.title":"Settings","settings.groupConnection":"Connection & Auth","settings.groupCapture":"Capture & Title","settings.groupDownload":"Download Behavior","settings.webuiUrl":"WebUI URL","settings.testConnection":"Test connection","settings.testing":"Testing...","settings.retest":"Retest","settings.webuiToken":"WebUI access password (optional)","settings.webuiTokenPlaceholder":"Matches m3u8dl server -t <token>","settings.webuiTokenHint":"Only needed when WebUI has an access password; stored in userscript storage only","settings.mediaExt":"Media extensions (comma or newline separated)","settings.mediaExtPlaceholder":"e.g. m3u8, mp4, mkv, avi, mov, wmv, flv, webm","settings.mediaExtHint":"Extensions used to recognize and capture media links","settings.excludeUrls":"Excluded URL rules (one per line, supports /regex/)","settings.excludePlaceholder":"e.g. localhost:6600, /example.com/, 127.0.0.1","settings.excludeHint":"Matching pages hide the panel and are not scanned","settings.titleRules":"Title replacement rules (regex, comma separated)","settings.titleRulesPlaceholder":"e.g. /\\[.*?\\]//g, /Episode .*?//g","settings.titleRulesHint":"Applied to resolved titles. Supports /pattern/flags or plain text","settings.titlePriority":"Title priority: 《Title》 > h1 / og:title > document.title (site suffix removed), with episode numbers restored","settings.autoStart":"Start download automatically","settings.autoStartHint":"When enabled, opening the download page triggers the download after 1 second","settings.autoClose":"Close the WebUI page after download starts","settings.autoCloseHint":"Only effective when automatic start is enabled","settings.captureHeaders":"Capture request headers","settings.captureHeadersHint":"Sends captured headers (Referer, Cookie, Authorization, etc., with transport noise headers removed) to improve hotlink protection and authentication compatibility; account library cookies are still injected by site domain","settings.downloadMode":"Download mode","settings.modeJump":"Open WebUI (default, shows new download dialog)","settings.modePost":"POST direct (silent queueing, no new tab)","settings.modeHint":"POST mode submits tasks directly from the script and shows per-item results, with retry for failed items. Login state comes from captured headers and account library cookies (injected by site domain)","settings.save":"Save","settings.saved":"Settings saved","settings.savedCount":"Saved {count} media extension types","settings.savedRules":"Applied {count} title replacement rules","settings.savedAutoClose":"Enabled auto-close of the WebUI page","settings.saveFailed":"Save failed","settings.invalidUrl":"WebUI URL cannot be empty","settings.invalidExt":"Media extension list cannot be empty","settings.invalidExtFormat":"Invalid media extension list","account.siteBilibili":"Bilibili","account.siteWeibo":"Weibo","account.siteDouyin":"Douyin","account.title":"Import login state to WebUI","account.currentSite":"Current site: {site}","account.unsupportedSite":"Unsupported (Bilibili / Weibo / Douyin only)","account.targetWebui":"Target WebUI: {url}","account.privacyHint":"Reads cookies for the current site and submits them to the account library. Cookies stay in memory and are never written to page storage.","account.httpOnlyHint":'Tampermonkey: Settings → Advanced → Security → "Allow scripts to access cookies"; Violentmonkey ≥ 2.35.1: enable GM_cookie HTTP-only access both globally and for this script.',"account.import":"Import","account.imported":"Import succeeded","account.importFailed":"Import failed","account.importedMessage":'Imported account "{label}" with {count} cookies',"account.incompleteHint":"No HttpOnly cookies included; login state may be incomplete. {hint}","account.noCookie":"No cookies found for {site}. Please sign in first{error}","account.siteUnsupported":"Account import is not supported on this site (Bilibili / Weibo / Douyin only)","account.tokenRequired":"WebUI requires an access password; set the token in Settings","account.badResponse":"WebUI returned an unparseable response (HTTP {status})","account.webuiRequestFailed":"WebUI request failed","account.importFailedWithStatus":"Import failed (HTTP {status})","webui.connectFailed":"Cannot connect to WebUI; check the URL in Settings","webui.timeout":"WebUI request timed out","webui.submitted":"Added to download queue","webui.tokenRequired":"WebUI requires an access password; set the token in Settings","webui.submitFailed":"Submission failed (HTTP {status})","webui.genericSubmitFailed":"Submission failed","webui.badResponse":"Unexpected WebUI response","webui.connected":"Connected","webui.connectError":"Connection failed","webui.httpError":"WebUI returned an error (HTTP {status})","webui.tokenPartial":"WebUI is reachable but requires an access password; set the token in Settings","cookies.unknownError":"Unknown error","cookies.apiUnavailable":"GM_cookie.list unavailable","cookies.timeout":"GM_cookie response timed out","cookies.noSiteCookie":"No cookies found for this site","cookies.gmUnavailable":"GM_cookie unavailable","main.menuImport":"Import login state to WebUI"}};function a(e,t){const n=Ke[Gt][e]??Ke["zh-CN"][e]??e;return t?n.replace(/\{(\w+)\}/g,(o,r)=>String(t[r]??"")):n}function U(){return GM_getValue(We,"http://localhost:6600").replace(/\/$/,"")}function Je(e){GM_setValue(We,e.trim().replace(/\/$/,""))}function le(){return GM_getValue(Be,"").trim()}function Xe(e){GM_setValue(Be,e.trim())}function Qe(){return GM_getValue(Oe,"")}function zt(e){GM_setValue(Oe,e)}function ue(){const e=GM_getValue(Ge,[]);if(Array.isArray(e)&&e.length>0){if(e.every(t=>typeof t=="string"&&/^[a-z0-9]+$/i.test(t)))return e;console.warn("[M3U8 Capture] Invalid media extension list in storage, using defaults")}return[...qt]}function Dt(e){if(Array.isArray(e)&&e.length>0){const t=e.map(n=>n.trim().toLowerCase()).filter(n=>n&&/^[a-z0-9]+$/i.test(n));return GM_setValue(Ge,t),t}return null}function Nt(){const e=GM_getValue(qe,null);if(e&&typeof e=="object"&&"x"in e&&"y"in e){const t=e;if(typeof t.x=="number"&&typeof t.y=="number")return t}return null}function Vt(e){GM_setValue(qe,e)}function jt(){return GM_getValue(Fe,!1)}function Ze(e){GM_setValue(Fe,e)}function et(){return GM_getValue(ze,!1)}function Yt(e){GM_setValue(ze,e)}function tt(){return GM_getValue(De,"")}function Kt(e){GM_setValue(De,e)}function nt(){return GM_getValue(Ne,!1)}function Jt(e){GM_setValue(Ne,e)}function de(){return GM_getValue(Ve,!1)}function Xt(e){GM_setValue(Ve,e)}function J(){return GM_getValue(je,!1)}function Qt(e){GM_setValue(je,e)}var Zt=new Set(["accept","accept-encoding","accept-language","connection","content-length","upgrade-insecure-requests"]);function ee(e){const t={};if(typeof Headers<"u"&&e instanceof Headers)e.forEach((n,o)=>{t[o.toLowerCase()]=n});else{const n=e;Object.keys(n).forEach(o=>{t[o.toLowerCase()]=n[o]})}return Object.keys(t).forEach(n=>{(Zt.has(n)||n.startsWith("sec-")||t[n]==null)&&delete t[n]}),t}function pe(e,t=!1){if(!e)return"";const n=Object.entries(e).filter(([,o])=>o!=null).map(([o,r])=>`${o}: ${r}`).join(`
`);return n?t?encodeURIComponent(n):n:""}function en(e,{captureHeaders:t,referer:n}){return e.map(o=>{const r={url:o.url};if(o.title&&(r.filename=o.title),t){const i=pe(ee(o.headers||{}))||pe({referer:o.pageUrl||n});i&&(r.headers=i)}return r})}function tn(e,t){return pe(ee(e&&Object.keys(e).length?e:{referer:t}),!0)}function me(e,t,n){return new Promise((o,r)=>{const i=le(),c={};i&&(c.authorization=i),n&&(c["content-type"]="application/json"),GM_xmlhttpRequest({method:e,url:t,headers:c,data:n?JSON.stringify(n):void 0,timeout:2e4,onload:l=>o({status:l.status,text:l.responseText||""}),onerror:()=>r(new Error(a("webui.connectFailed"))),ontimeout:()=>r(new Error(a("webui.timeout")))})})}function fe(e){try{return JSON.parse(e||"{}")}catch{return{}}}async function nn(e){try{const t=en(e,{captureHeaders:de(),referer:window.location.href}),n=await me("POST",`${U()}/api/download`,{list:t});if(n.status===401)return{ok:!1,status:401,message:a("webui.tokenRequired"),results:[]};const o=fe(n.text);return n.status>=400||o.code!==0?{ok:!1,status:n.status,message:o.message||a("webui.submitFailed",{status:n.status}),results:o.results||[]}:{ok:!0,status:n.status,message:o.message||a("webui.submitted"),results:o.results||[]}}catch(t){return{ok:!1,status:0,message:t.message||a("webui.genericSubmitFailed"),results:[]}}}async function on(){try{const e=await me("GET",`${U()}/api/site-rules`);if(e.status>=400)return{ok:!1,error:`HTTP ${e.status}`};const t=fe(e.text);return t.code!==0?{ok:!1,error:t.message||"bad response"}:{ok:!0,ruleset:(t.data||{}).ruleset}}catch(e){return{ok:!1,error:e?.message||"request failed"}}}async function rn(){try{const e=await me("GET",`${U()}/api/config`);if(e.status===401)return{ok:!1,message:a("webui.tokenPartial")};if(e.status>=400)return{ok:!1,message:a("webui.httpError",{status:e.status})};const t=fe(e.text);return t.code!==0?{ok:!1,message:t.message||a("webui.badResponse")}:{ok:!0,message:a("webui.connected")}}catch(e){return{ok:!1,message:e.message||a("webui.connectError")}}}var an=864e5;function sn(e){return!!e&&typeof e=="object"&&!Array.isArray(e)}var ge=ce(Ht),X=ge;function ot(){try{const e=GM_getValue(Ye,null);if(!e||!sn(e))return null;const t=Number(e.fetchedAt);return Number.isFinite(t)?{ruleset:ce(e.ruleset),fetchedAt:t}:null}catch{return null}}var rt=ot();rt?.ruleset.rules.length&&(X=He(ge,rt.ruleset));var he=JSON.stringify(X.rules);function at(){return he}function be(e){try{const t=new URL(e||window.location.href).hostname;return Ot(X,t)}catch{return}}function it(){return be(window.location.href)}async function cn(){const e=ot();if(e&&Date.now()-e.fetchedAt<an)return!1;const t=await on();if(!t.ok||!t.ruleset)return!1;const n=ce(t.ruleset);if(!n.rules.length)return!1;const o=he;X=He(ge,n),he=JSON.stringify(X.rules);try{GM_setValue(Ye,{ruleset:n,fetchedAt:Date.now()})}catch{}return at()!==o}var te=null,st="",E=window.top&&window.top!==window.self;function xe(e,t=document.head,n="css"){const o=e.length<50?GM_getResourceText(e):e;return Promise.resolve(GM_addElement(t,n==="css"?"style":"script",{type:n==="css"?"text/css":"text/javascript",textContent:o}))}function ct(){const e=ue(),t=e.join(",");return st===t&&te||(te=new RegExp(`\\.(${e.join("|")})(\\?|$|#)`,"i"),st=t),te}function q(e){const t=e||window.location.href;if(t.startsWith(U()))return!0;const n=be(t);for(const i of n?.excludeUrlPatterns||[])try{if(new RegExp(i,"i").test(t))return!0}catch{}const o=[...Ft],r=Qe();r.trim()&&o.push(...r.split(`
`).map(i=>i.trim()).filter(i=>i));for(const i of o)try{if(t.includes(i)||i.startsWith("/")&&i.endsWith("/")&&new RegExp(i.slice(1,-1)).test(t))return!0}catch(c){console.warn("[M3U8 Capture] 排除规则格式错误:",i,c)}return!1}function lt(e){return new Promise((t,n)=>{navigator.clipboard?.writeText?navigator.clipboard.writeText(e).then(()=>t(!0)).catch(()=>{ut(e)?t(!0):n(new Error("复制失败"))}):ut(e)?t(!0):n(new Error("复制失败"))})}function ut(e){try{const t=document.createElement("textarea");t.value=e,t.style.position="fixed",t.style.opacity="0",t.style.left="-9999px",document.body.appendChild(t),t.select(),t.setSelectionRange(0,e.length);const n=document.execCommand("copy");return document.body.removeChild(t),n}catch(t){return console.error("[M3U8 Capture] fallbackCopy failed:",t),!1}}function _(e,t=window.location.href){if(!e||typeof e!="string")return"";const n=e.trim();if(!n)return"";try{const o=new URL(n,t);return o.protocol==="http:"||o.protocol==="https:"?o.href:""}catch{return""}}function dt(e){try{const t=new URL(e);return`${t.protocol}//${t.host}${t.pathname}`}catch{return e}}function we(e){return"touches"in e&&e.touches.length>0?{x:e.touches[0].clientX,y:e.touches[0].clientY}:"changedTouches"in e&&e.changedTouches.length>0?{x:e.changedTouches[0].clientX,y:e.changedTouches[0].clientY}:{x:e.clientX,y:e.clientY}}function pt(e){if(!e||typeof e!="string"||e==="NaN"||e==="undefined")return"";const t=tt();if(!t.trim())return e;try{const n=t.split(/,|\n/).map(r=>r.trim()).filter(r=>r);let o=e;for(const r of n)if(r)try{if(r.startsWith("/")&&r.endsWith("/")&&r.length>2){const i=r.lastIndexOf("/"),c=r.slice(1,i),l=r.slice(i+1),u=new RegExp(c,l);o=o.replace(u,"")}else o=o.replaceAll(r,"")}catch(i){console.warn("[M3U8 Capture] 标题替换规则格式错误:",r,i)}return o=o.replace(/\s+/g," ").trim(),o}catch(n){return console.warn("[M3U8 Capture] 应用标题替换规则失败:",n),e}}function v(e){return e?String(e).replace(/\s+/g," ").trim():""}function y(e){return e==null?"":String(e).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}var ln=/\s+[-–—_|·・－]\s+/,un=/第\s*[0-9０-９一二三四五六七八九十百零]+\s*[季集話话期]/g,dn=/《([^《》]{1,80})》/,pn=new Set(["","播放","视频","正片","完整版","高清","高清在线","在线观看","在线播放","免费观看","观看","下载","视频播放","剧集","电影","动漫","首页","视频首页","加载中","正在播放","play","video"]),mn=[{selector:"h1",score:100},{selector:"h2",score:85},{selector:"h3",score:60},{selector:'.title, .sub-title, [class*="title"], [id*="title"]',score:70}],fn=[{selector:'meta[property="og:title"]',score:95},{selector:'meta[name="twitter:title"]',score:90},{selector:'meta[itemprop="name"]',score:80}],mt=new WeakMap;function ne(e){const t=v(e).toLowerCase();return!!(!t||pn.has(t)||/^第\s*[0-9０-９一二三四五六七八九十百零]+\s*[季集話话期]$/.test(t)||!/[\p{L}\p{N}]/u.test(t))}function ft(e){const t=dn.exec(v(e));return t?v(t[1]):""}function oe(e){const t=v(e);if(!t)return[];const n=[];for(const o of t.matchAll(un)){const r=v(o[0]);r&&!n.includes(r)&&n.push(r)}return n}function gt(e){const t=v(e);if(!t)return"";const n=t.split(ln).map(o=>v(o)).filter(Boolean);return n.length>1?n[0]:t}function ht(e){if(typeof HTMLElement>"u"||!(e instanceof HTMLElement))return 0;if(e.hidden)return-40;const t=window.getComputedStyle(e);return t&&(t.display==="none"||t.visibility==="hidden")||e.isConnected&&e.getClientRects().length===0?-40:0}function bt(e){try{if(typeof e.closest=="function"&&e.closest('nav, header, aside, footer, [role="navigation"]'))return-40}catch{}return 0}function xt(e){const t=e.length;return t>=4&&t<=60?15:0}function gn(e){const t=[];for(const{selector:n,score:o}of fn){const r=e.querySelector(n),i=v(r?.getAttribute("content"));i&&i.length<=120&&t.push({text:i,score:o,splittable:!0})}for(const{selector:n,score:o}of mn){let r=[];try{r=Array.from(e.querySelectorAll(n))}catch{continue}for(const i of r.slice(0,8)){const c=v(i.textContent);!c||c.length>120||t.push({text:c,score:o+ht(i)+bt(i)+xt(c),splittable:!1})}}return t}function hn(e,t){const n=v(e.title),o=gn(e);for(const d of t?.titleSelectors||[]){let s=[];try{s=Array.from(e.querySelectorAll(d))}catch{continue}let p=!1;for(const f of s.slice(0,4)){const b=v(f.textContent);!b||b.length>120||(p=!0,o.push({text:b,score:130+ht(f)+bt(f)+xt(b),splittable:!1}))}if(p)break}o.sort((d,s)=>s.score-d.score);const r=o[0];let i="",c="";for(const d of o){const s=ft(d.text);if(s){i=s,c=d.text;break}}i||(i=ft(n),c=n);let l="";i?l=i:r&&!ne(r.text)?l=r.splittable?gt(r.text):r.text:l=gt(n),l||(l=r?r.text:n);const u=[...oe(n),...oe(c)];for(const d of u)d&&!l.includes(d)&&(l=`${l} ${d}`);if(t?.titleStripPatterns?.length){const d=l;for(const s of t.titleStripPatterns)try{l=l.replace(new RegExp(s,"i"),"")}catch{}l=v(l)||d}return v(l)}function bn(e){if(!E)return e;try{const t=window.top?.document;if(t)return t}catch{}return e}function wt(e=document){const t=bn(e),n=t.location?.href??"",o=`${t.title}|${n}|${at()}`,r=mt.get(t);if(r&&r.key===o)return r.value;const i=hn(t,be(n));return mt.set(t,{key:o,value:i}),i}function xn(e,t,n){const o=v(e),r=v(t),i=v(n);if(r&&!ne(r)){let l=r;o&&!ne(o)&&o!==r&&!r.includes(o)&&o.length>r.length+4&&(l=o);for(const u of oe(o))l.includes(u)||(l=`${l} ${u}`);return v(l)}for(const l of[o,i])if(l&&!ne(l))return l;const c=[o,r,i].map(l=>oe(l)[0]).find(Boolean)??"";if(c){const l=r||i;return l&&!l.includes(c)?v(`${l} ${c}`):c}return r||o||i||""}var ve={bilibili:{domain:".bilibili.com",rootDomain:"bilibili.com",url:"https://www.bilibili.com",labelKey:"account.siteBilibili"},weibo:{domain:".weibo.com",rootDomain:"weibo.com",url:"https://weibo.com",labelKey:"account.siteWeibo"},douyin:{domain:".douyin.com",rootDomain:"douyin.com",url:"https://www.douyin.com",labelKey:"account.siteDouyin"}},wn=Object.keys(ve);function vn(){const e=globalThis;return typeof e.GM_cookie<"u"&&e.GM_cookie?e.GM_cookie:e.GM?.cookie?e.GM.cookie:null}function yn(e,t,n=6e3){return new Promise((o,r)=>{let i=!1;const c=s=>{if(i)return;const p=Array.isArray(s)?s:s?.cookies;Array.isArray(p)&&(i=!0,o(p))},l=s=>{i||(i=!0,r(s instanceof Error?s:new Error(String(s||a("cookies.unknownError")))))},u=(s,p)=>p?l(p):c(s),d=s=>{s&&typeof s.then=="function"&&s.then(c,l)};try{const s=e;typeof e=="function"?d(e("list",t,u)):typeof s.list=="function"?d(s.list(t,u)):l(a("cookies.apiUnavailable"))}catch(s){l(s)}setTimeout(()=>l(a("cookies.timeout")),n)})}function kn(e){return{name:String(e.name||""),value:e.value==null?"":String(e.value),domain:String(e.domain||""),path:e.path||"/",secure:!!e.secure,httpOnly:!!e.httpOnly,expires:Number(e.expirationDate)>0?Math.floor(Number(e.expirationDate)):0}}function vt(e,t){const n=String(e||"").replace(/^\./,"").toLowerCase(),o=String(t||"").replace(/^\./,"").toLowerCase();return!n||!o?!1:n===o||n.endsWith(`.${o}`)}function Sn(){return document.cookie.split(";").map(e=>e.trim()).filter(Boolean).map(e=>{const t=e.indexOf("=");return{name:t<0?e:e.slice(0,t),value:t<0?"":e.slice(t+1),domain:location.hostname,path:"/",secure:location.protocol==="https:",httpOnly:!1,expires:0}})}async function Tn(e){const t=vn();let n="";if(t){const o=[{url:location.href},{domain:location.hostname},{}];for(const r of o)try{const i=(await yn(t,r)).map(kn).filter(c=>c.name&&vt(c.domain,e));if(i.length)return{cookies:i,source:"gm",httpOnlyCount:i.filter(c=>c.httpOnly).length};n=a("cookies.noSiteCookie")}catch(i){n=i?.message||String(i)}}else n=a("cookies.gmUnavailable");return{cookies:Sn().filter(o=>vt(o.domain,e)),source:"document",error:n,httpOnlyCount:0}}var Cn=wn.map(e=>({site:e,domain:ve[e].rootDomain,label:a(ve[e].labelKey)})),yt=a("account.httpOnlyHint");function kt(e=location.hostname){const t=String(e||"").toLowerCase();return Cn.find(n=>t===n.domain||t.endsWith(`.${n.domain}`))||null}function En(e,t){return new Promise((n,o)=>{const r=le(),i={"content-type":"application/json"};r&&(i.authorization=r),GM_xmlhttpRequest({method:"POST",url:e,headers:i,data:JSON.stringify(t),timeout:15e3,onload:c=>n({status:c.status,text:c.responseText||""}),onerror:()=>o(new Error(a("webui.connectFailed"))),ontimeout:()=>o(new Error(a("webui.timeout")))})})}async function Mn(){const e=kt();if(!e)return{ok:!1,message:a("account.siteUnsupported")};const{cookies:t,source:n,error:o,httpOnlyCount:r}=await Tn(e.domain);if(!t.length)return{ok:!1,message:a("account.noCookie",{site:e.label,error:o?` (${o})`:""}),source:n,cookieCount:0,hint:n==="document"?yt:void 0};let i;try{i=await En(`${U()}/api/accounts`,{site:e.site,cookies:t})}catch(u){return{ok:!1,message:u?.message||a("account.webuiRequestFailed"),source:n,cookieCount:t.length,httpOnlyCount:r}}let c={};try{c=JSON.parse(i.text||"{}")}catch{return{ok:!1,message:a("account.badResponse",{status:i.status}),source:n,cookieCount:t.length}}if(i.status===401)return{ok:!1,message:a("account.tokenRequired"),source:n,cookieCount:t.length,httpOnlyCount:r};if(c.code!==0||!c.data)return{ok:!1,message:c.message||a("account.importFailedWithStatus",{status:i.status}),source:n,cookieCount:t.length,httpOnlyCount:r};const l=n==="document"||r===0;return{ok:!0,message:a("account.importedMessage",{label:c.data.label||e.label,count:t.length}),source:n,cookieCount:t.length,httpOnlyCount:r,hint:l?a("account.incompleteHint",{hint:yt}):void 0}}var $n=`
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
`;function S(e,t="0 0 24 24"){return`<svg viewBox="${t}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${e}</svg>`}var M={brand:S('<rect x="2.5" y="4" width="19" height="16" rx="2.5"/><path d="M7 4v16M17 4v16M2.5 9h4.5M2.5 15h4.5M17 9h4.5M17 15h4.5"/>'),select:S('<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m8 12 2.7 2.7L16.5 9"/>'),lock:S('<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>'),settings:S('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1-2 2-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21h-2.8v-.7a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1-2-2 .1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3v-2.8h.7a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1 2-2 .1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3h2.8v.7a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1 2 2-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21v2.8h-.7a1.6 1.6 0 0 0-1.5 1Z"/>'),minimize:S('<path d="M5 12h14"/>'),trash:S('<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 13h10l1-13M10 11v6M14 11v6"/>'),search:S('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),download:S('<path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>'),plus:S('<path d="M12 5v14M5 12h14"/>'),play:S('<circle cx="12" cy="12" r="9"/><path d="m10 8.5 6 3.5-6 3.5z"/>'),copy:S('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3"/>'),close:S('<path d="M6 6l12 12M18 6 6 18"/>'),empty:S('<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><circle cx="8" cy="10" r="1.5"/><path d="m3 16 5-4 4 3 3-2.5 6 4.5"/>')},re=null;async function _n(){const e=n=>{re=n},t=()=>re||document.body;unsafeWindow.SetSwalTarget=e,window.SetSwalTarget=e,unsafeWindow.GetSwalTarget=t,window.GetSwalTarget=t;try{const n=GM_getResourceText("SwalJS").replace(/document\.body/g,"GetSwalTarget()"),o=()=>xe(n,document.head||document.documentElement,"script").then(()=>{const r=window.Swal||window.Sweetalert2||unsafeWindow.Swal||unsafeWindow.Sweetalert2;if(r){const i=re;window.Swal=i?r.mixin({target:i}):r,unsafeWindow.Swal=window.Swal}}).catch(r=>{console.error("[M3U8 Capture] Failed to add SweetAlert2 script:",r)});document.head||document.documentElement?await o():document.readyState==="loading"?document.addEventListener("DOMContentLoaded",()=>{o()}):setTimeout(()=>{o()},50)}catch(n){console.error("[M3U8 Capture] Failed to load SweetAlert2:",n)}}function Ln(e,t){re=t,xe(GM_getResourceText("SwalCSS").replace(/([\d.]+)rem/g,"$1em").replace(/:root *{/,`#${t.id} {`).replace(/body/g,""),e,"css")}function Un(e){xe(GM_getResourceText("TailwindCSS").replace(/([\d.]+)rem/g,"$1em"),e,"css")}var F=null,$=null,g=null,m=null,T=null,P=jt(),ae=!1,ie={x:0,y:0},G=!1,se={x:0,y:0},ye={x:0,y:0},z=!1,D=null,R={x:0,y:0},H=new Map,ke=!1,N=!1,k=new Set,Se="",W="";function St(){if(F)return $;F=document.createElement("div"),F.id="m3u8-capture-shadow-host",F.style.cssText="position: fixed; top: 0; left: 0; width: 100%; height: 100%; pointer-events: none; z-index: 9999999;",document.body.appendChild(F),$=F.attachShadow({mode:"open"});const e=document.createElement("div");e.id="m3u8-capture-swal-container",$.appendChild(e),Ln($,e),Un($);const t=document.createElement("style");t.textContent=$n,$.appendChild(t),_n();const n=document.createElement("div");return n.id="m3u8-capture-toast",n.setAttribute("role","status"),$.appendChild(n),$}var Te=null;function Tt(e){const t=$?.getElementById("m3u8-capture-toast");t&&(t.textContent=e,t.classList.add("show"),Te&&clearTimeout(Te),Te=setTimeout(()=>t.classList.remove("show"),2200))}function Ct(){if(m||E)return;const e=St();if(!e)return;m=document.createElement("div"),m.id="m3u8-capture-toggle-btn",m.style.cssText="bottom: 30vh; right: 20px; z-index: 99998;",m.className=`mc-fab ${P?"hidden":""}`,m.setAttribute("role","button"),m.setAttribute("tabindex","0"),m.setAttribute("aria-label",a("ui.toggleHint")),m.innerHTML=M.brand,T=document.createElement("span"),T.id="m3u8-capture-toggle-badge",T.className="mc-fab-badge hidden",T.textContent="0",m.appendChild(T);const t=n=>{if(!m)return;G=!0,z=!1;const o=we(n);ye={x:o.x,y:o.y};const r=m.getBoundingClientRect();se.x=o.x-r.left,se.y=o.y-r.top,R.x=r.left,R.y=r.top;const i=window.getComputedStyle(m);i.transform&&i.transform!=="none"&&(m.style.transform="none",m.style.left=`${r.left}px`,m.style.top=`${r.top}px`,m.style.right="auto",m.style.bottom="auto"),m.classList.add("is-dragging"),m.style.transition="none",n.preventDefault(),n.stopPropagation()};m.addEventListener("mousedown",t),m.addEventListener("touchstart",t,{passive:!1}),m.addEventListener("click",()=>{z||Ee()}),m.addEventListener("keydown",n=>{(n.key==="Enter"||n.key===" ")&&(n.preventDefault(),Ee())}),m.addEventListener("touchend",n=>{G&&!z&&(n.preventDefault(),n.stopPropagation(),Ee())},{passive:!1}),e.appendChild(m),Ce()}function Ce(){if(!T||E||!x)return;const e=x.size,t=e>0?e>99?"99+":e.toString():"";t===T.textContent&&!T.classList.contains("hidden")||(T.textContent=t,T.classList.toggle("hidden",e===0),e>0&&(T.classList.remove("pop"),T.offsetWidth,T.classList.add("pop")))}var B=null;function Ee(){E||!$e()||(P=!0,Ze(!0),B&&(clearTimeout(B),B=null),g&&(g.style.display="flex",g.classList.remove("panel-leave","panel-enter"),g.offsetWidth,g.classList.add("panel-enter")),m&&m.classList.add("hidden"))}function Me(){E||(P=!1,Ze(!1),g&&(g.classList.remove("panel-enter"),g.classList.add("panel-leave"),B&&clearTimeout(B),B=setTimeout(()=>{!P&&g&&(g.style.display="none"),B=null},200)),m?m.classList.remove("hidden"):Ct(),Ce())}function Et(){const e=window.Swal;e&&e.fire({title:a("ui.clearTitle"),text:a("ui.clearText"),icon:"warning",showCancelButton:!0,confirmButtonText:a("ui.ok"),cancelButtonText:a("ui.cancel")}).then(t=>{t.isConfirmed&&x&&(x.clear(),k.clear(),Ae())})}function $e(){if(!document.body||E)return null;if(g)return g;const e=St();if(!e)return null;const t=document.createElement("div");t.id="m3u8-capture-panel";const n=Nt(),o=n&&window.innerWidth>768?{left:`${Math.max(0,Math.min(n.x,window.innerWidth-450))}px`,top:`${Math.max(0,Math.min(n.y,window.innerHeight-350))}px`,right:"auto"}:{right:"20px",top:"30vh"};t.className=P?"panel-enter":"",t.style.cssText=`
          position: fixed;
          z-index: 1059;
          ${o.left?`left: ${o.left};`:""}
          ${o.top?`top: ${o.top};`:""}
          ${o.right?`right: ${o.right};`:""}
          display: ${P?"flex":"none"};
      `,t.setAttribute("role","dialog"),t.setAttribute("aria-label",a("ui.panelTitle")),t.innerHTML=`
          <div id="m3u8-capture-header" class="mc-header">
              <div class="mc-brand">
                  <span class="mc-brand-icon">${M.brand}</span>
                  <span class="mc-brand-title">${a("ui.panelTitle")}</span>
                  <span id="m3u8-capture-count" class="mc-count" aria-live="polite">0</span>
              </div>
              <div class="mc-header-actions">
                  <button type="button" id="m3u8-capture-select" class="mc-icon-btn" title="${a("ui.btnSelect")}" aria-label="${a("ui.btnSelect")}">${M.select}</button>
                  <button type="button" id="m3u8-capture-account" class="mc-icon-btn" title="${a("ui.btnAccount")}" aria-label="${a("ui.btnAccount")}">${M.lock}</button>
                  <button type="button" id="m3u8-capture-settings" class="mc-icon-btn" title="${a("ui.btnSettings")}" aria-label="${a("ui.btnSettings")}">${M.settings}</button>
                  <button type="button" id="m3u8-capture-toggle" class="mc-icon-btn" title="${a("ui.btnHide")}" aria-label="${a("ui.btnHide")}">${M.minimize}</button>
                  <button type="button" id="m3u8-capture-clear" class="mc-icon-btn" title="${a("ui.btnClear")}" aria-label="${a("ui.btnClear")}">${M.trash}</button>
              </div>
          </div>
          <div id="m3u8-capture-toolbar" class="mc-toolbar">
              <div class="mc-filter-row">
                  <input id="m3u8-capture-search" type="search" aria-label="${a("ui.searchPlaceholder")}" class="mc-search" placeholder="${a("ui.searchPlaceholder")}">
                  <select id="m3u8-capture-type-filter" aria-label="${a("ui.allTypes")}" class="mc-select">
                      <option value="">${a("ui.allTypes")}</option>
                  </select>
              </div>
              <div id="m3u8-capture-batch" class="mc-batch-bar hidden">
                  <span id="m3u8-capture-selected-label">${a("ui.selected",{count:0})}</span>
                  <div class="mc-batch-actions">
                      <button type="button" id="m3u8-capture-select-all" class="mc-chip-btn">${a("ui.selectAll")}</button>
                      <button type="button" id="m3u8-capture-batch-download" class="mc-chip-btn primary">${a("ui.batchDownload")}</button>
                      <button type="button" id="m3u8-capture-batch-delete" class="mc-chip-btn danger">${a("ui.deleteSelected")}</button>
                  </div>
              </div>
          </div>
          <div id="m3u8-capture-content" class="mc-content">
              <div id="m3u8-capture-list" class="mc-list"></div>
              <div id="m3u8-capture-empty" class="mc-empty hidden">
                  <div class="mc-empty-icon">${M.empty}</div>
                  <div id="m3u8-capture-empty-title" class="mc-empty-title">${a("ui.emptyTitle")}</div>
                  <div id="m3u8-capture-empty-hint" class="mc-empty-hint">${a("ui.emptyHint")}</div>
              </div>
          </div>
      `,e.appendChild(t),g=t;const r=t.querySelector("#m3u8-capture-header");if(!r)return g;const i=h=>{const w=h.target;if(w.tagName==="BUTTON"||w.closest("button"))return;ae=!0;const C=we(h),I=t.getBoundingClientRect();ie.x=C.x-I.left,ie.y=C.y-I.top,t.classList.add("is-dragging"),h.preventDefault(),h.stopPropagation()};r.addEventListener("mousedown",i),r.addEventListener("touchstart",i,{passive:!1});const c=h=>{const w=we(h);if(ae&&g){h.preventDefault();const C=w.x-ie.x,I=w.y-ie.y,j=window.innerWidth-t.offsetWidth,Y=window.innerHeight-t.offsetHeight,L=Math.max(0,Math.min(C,j)),Ie=Math.max(0,Math.min(I,Y));t.style.left=`${L}px`,t.style.top=`${Ie}px`,t.style.right="auto"}if(G&&m){h.preventDefault();const C=w.x-se.x,I=w.y-se.y,j=window.innerWidth-m.offsetWidth,Y=window.innerHeight-m.offsetHeight,L=Math.max(0,Math.min(C,j)),Ie=Math.max(0,Math.min(I,Y));R.x=L,R.y=Ie,D||(D=requestAnimationFrame(()=>{m&&G&&(m.style.transform=`translate(${R.x}px, ${R.y}px)`,m.style.left="0",m.style.top="0",m.style.right="auto",m.style.bottom="auto"),D=null})),Math.sqrt((w.x-ye.x)**2+(w.y-ye.y)**2)>5&&(z=!0)}},l=h=>{if(ae){if(ae=!1,g){g.classList.remove("is-dragging");const w=g.getBoundingClientRect();Vt({x:w.left,y:w.top})}h.preventDefault()}G&&(G=!1,D&&(cancelAnimationFrame(D),D=null),m&&(m.classList.remove("is-dragging"),m.style.transition="",z&&(m.style.transform=`translate(${R.x}px, ${R.y}px)`,m.style.left="0",m.style.top="0",m.style.right="auto",m.style.bottom="auto")),z&&h.preventDefault())};document.addEventListener("mousemove",c),document.addEventListener("mouseup",l),document.addEventListener("touchmove",c,{passive:!1}),document.addEventListener("touchend",l,{passive:!1}),document.addEventListener("touchcancel",l,{passive:!1});const u=h=>w=>{w.preventDefault(),w.stopPropagation(),h()},d=t.querySelector("#m3u8-capture-toggle");d&&(d.addEventListener("click",u(()=>Me())),d.addEventListener("touchend",u(()=>Me()),{passive:!1}));const s=t.querySelector("#m3u8-capture-clear");s&&(s.addEventListener("click",u(()=>Et())),s.addEventListener("touchend",u(()=>Et()),{passive:!1}));const p=t.querySelector("#m3u8-capture-settings");p&&(p.addEventListener("click",u(()=>Mt())),p.addEventListener("touchend",u(()=>Mt()),{passive:!1}));const f=t.querySelector("#m3u8-capture-select");if(f){const h=()=>{N=!N,N||k.clear(),f.classList.toggle("active",N),V()};f.addEventListener("click",u(h)),f.addEventListener("touchend",u(h),{passive:!1})}const b=t.querySelector("#m3u8-capture-account");return b&&(b.addEventListener("click",u(()=>{_e()})),b.addEventListener("touchend",u(()=>{_e()}),{passive:!1})),t.querySelector("#m3u8-capture-search")?.addEventListener("input",h=>{Se=h.target.value.trim().toLowerCase(),V()}),t.querySelector("#m3u8-capture-type-filter")?.addEventListener("change",h=>{W=h.target.value,V()}),t.querySelector("#m3u8-capture-select-all")?.addEventListener("click",u(()=>{const h=Ue(),w=h.length>0&&h.every(C=>k.has(C));for(const C of h)w?k.delete(C):k.add(C);V()})),t.querySelector("#m3u8-capture-batch-download")?.addEventListener("click",u(()=>{Hn()})),t.querySelector("#m3u8-capture-batch-delete")?.addEventListener("click",u(()=>{for(const h of k)x.delete(h);k.clear(),V()})),!P&&!m&&Ct(),g}function Mt(e=$){const t=window.Swal;if(!t)return;const n=Qe(),o=ue(),r=et(),i=tt(),c=nt(),l=de();t.fire({title:a("settings.title"),html:`
              <div class="text-left">
                  <details open class="mc-details">
                      <summary>${a("settings.groupConnection")}</summary>
                      <div class="mc-details-body">
                          <label class="mc-field-label" for="swal-webui-url">${a("settings.webuiUrl")}</label>
                          <input id="swal-webui-url" type="text" value="${y(U())}" class="mc-field" placeholder="http://localhost:6600">
                          <div style="display:flex;align-items:center;gap:8px;margin:8px 0 4px;">
                              <button type="button" id="swal-test-connection" class="mc-inline-btn">${a("settings.testConnection")}</button>
                              <span id="swal-connection-result" class="mc-hint"></span>
                          </div>
                          <label class="mc-field-label" for="swal-webui-token">${a("settings.webuiToken")}</label>
                          <input id="swal-webui-token" type="password" value="${y(le())}" class="mc-field" placeholder="${a("settings.webuiTokenPlaceholder")}">
                          <p class="mc-hint">${a("settings.webuiTokenHint")}</p>
                      </div>
                  </details>
                  <details class="mc-details">
                      <summary>${a("settings.groupCapture")}</summary>
                      <div class="mc-details-body">
                          <label class="mc-field-label" for="swal-media-ext-list">${a("settings.mediaExt")}</label>
                          <textarea id="swal-media-ext-list" rows="2" class="mc-field" placeholder="${a("settings.mediaExtPlaceholder")}">${y(o.join(", "))}</textarea>
                          <p class="mc-hint">${a("settings.mediaExtHint")}</p>
                          <label class="mc-field-label" for="swal-exclude-urls">${a("settings.excludeUrls")}</label>
                          <textarea id="swal-exclude-urls" rows="2" class="mc-field" placeholder="${a("settings.excludePlaceholder")}">${y(n)}</textarea>
                          <p class="mc-hint">${a("settings.excludeHint")}</p>
                          <label class="mc-field-label" for="swal-title-replace-rules">${a("settings.titleRules")}</label>
                          <textarea id="swal-title-replace-rules" rows="2" class="mc-field" placeholder="${a("settings.titleRulesPlaceholder")}">${y(i)}</textarea>
                          <p class="mc-hint">${a("settings.titleRulesHint")}</p>
                          <p class="mc-hint">${a("settings.titlePriority")}</p>
                      </div>
                  </details>
                  <details open class="mc-details">
                      <summary>${a("settings.groupDownload")}</summary>
                      <div class="mc-details-body">
                          <label class="mc-field-label" for="swal-download-mode">${a("settings.downloadMode")}</label>
                          <select id="swal-download-mode" class="mc-field">
                              <option value="jump" ${J()?"":"selected"}>${a("settings.modeJump")}</option>
                              <option value="post" ${J()?"selected":""}>${a("settings.modePost")}</option>
                          </select>
                          <p class="mc-hint">${a("settings.modeHint")}</p>
                          <label class="mc-check-row"><input id="swal-auto-start" type="checkbox" ${r?"checked":""}><span>${a("settings.autoStart")}</span></label>
                          <p class="mc-hint">${a("settings.autoStartHint")}</p>
                          <label class="mc-check-row"><input id="swal-auto-close-webui" type="checkbox" ${c?"checked":""}><span>${a("settings.autoClose")}</span></label>
                          <p class="mc-hint">${a("settings.autoCloseHint")}</p>
                          <label class="mc-check-row"><input id="swal-capture-headers" type="checkbox" ${l?"checked":""}><span>${a("settings.captureHeaders")}</span></label>
                          <p class="mc-hint">${a("settings.captureHeadersHint")}</p>
                      </div>
                  </details>
              </div>
          `,showCancelButton:!0,confirmButtonText:a("settings.save"),cancelButtonText:a("ui.cancel"),width:"600px",didRender:()=>{const u=e?.getElementById("swal-test-connection");!u||u.getAttribute("data-bound")||(u.setAttribute("data-bound","1"),u.addEventListener("click",async()=>{const d=e?.getElementById("swal-webui-url"),s=e?.getElementById("swal-webui-token"),p=e?.getElementById("swal-connection-result");d?.value.trim()&&Je(d.value.trim()),s&&Xe(s.value.trim()),u.textContent=a("settings.testing");const f=await rn();u.textContent=a("settings.retest"),p&&(p.textContent=f.message,p.className=`mc-hint ${f.ok?"ok":"err"}`)}))},preConfirm:()=>{if(!e)return!1;const u=L=>e.getElementById(L),d=u("swal-webui-url")?.value.trim()||"",s=u("swal-webui-token")?.value.trim()||"",p=u("swal-exclude-urls")?.value.trim()||"",f=u("swal-media-ext-list")?.value.trim()||"",b=u("swal-title-replace-rules")?.value.trim()||"",h=u("swal-auto-start")?.checked||!1,w=u("swal-auto-close-webui")?.checked||!1,C=u("swal-capture-headers")?.checked||!1,I=u("swal-download-mode")?.value==="post",j=window.Swal;if(!d)return j.showValidationMessage(a("settings.invalidUrl")),!1;const Y=f.split(/[,\n\s]+/).map(L=>L.trim()).filter(L=>L);return Y.length===0?(j.showValidationMessage(a("settings.invalidExt")),!1):{url:d,token:s,excludeUrls:p,mediaExtList:Y,titleReplaceRules:b,autoStart:h,autoCloseWebui:w,captureHeaders:C,postDownload:I}}}).then(u=>{if(u.isConfirmed&&u.value){const d=u.value;Je(d.url),Xe(d.token),zt(d.excludeUrls),Yt(d.autoStart),Jt(d.autoCloseWebui),Kt(d.titleReplaceRules),Xt(d.captureHeaders),Qt(d.postDownload);const s=Dt(d.mediaExtList);if(s){let p=a("settings.savedCount",{count:s.length});if(d.titleReplaceRules){const f=d.titleReplaceRules.split(/,|\n/).filter(b=>b.trim()).length;p+=` · ${a("settings.savedRules",{count:f})}`}d.autoCloseWebui&&(p+=` · ${a("settings.savedAutoClose")}`),Tt(p)}else Tt(`${a("settings.saveFailed")}：${a("settings.invalidExtFormat")}`)}})}async function Rn(e=5e3){const t=Date.now();for(;!window.Swal;){if(Date.now()-t>e)return!1;await new Promise(n=>setTimeout(n,100))}return!0}async function _e(){if(E||($e(),!await Rn()))return;const e=window.Swal,t=kt(),n=await e.fire({title:a("account.title"),html:`
            <div class="text-left">
                <p class="mc-hint" style="margin-top:0">${a("account.currentSite",{site:""})}<b style="color:var(--mc-text)">${t?`${t.label}（${y(t.domain)}）`:a("account.unsupportedSite")}</b></p>
                <p class="mc-hint">${a("account.targetWebui",{url:y(U())})}</p>
                <p class="mc-hint">${a("account.privacyHint")}</p>
                <p class="mc-hint">${y(a("account.httpOnlyHint"))}</p>
            </div>
        `,showCancelButton:!0,confirmButtonText:a("account.import"),cancelButtonText:a("ui.cancel"),width:"520px",preConfirm:()=>Mn()});if(!n.isConfirmed||!n.value)return;const o=n.value;await e.fire({icon:o.ok?"success":"error",title:o.ok?a("account.imported"):a("account.importFailed"),html:`<div class="text-left">${y(o.message)}${o.hint?`<p class="mc-hint" style="margin-top:10px">${y(o.hint)}</p>`:""}</div>`,confirmButtonText:a("ui.gotIt"),width:"520px"})}function $t(e){const t=window.top&&window.top!==window;try{const o=window.open(e,"_blank");if(o&&!o.closed)return!0}catch(o){console.warn("[M3U8 Capture] window.open failed:",o)}if(t&&window.top){try{const o=window.top.open(e,"_blank");if(o&&!o.closed)return!0}catch(o){console.warn("[M3U8 Capture] window.top.open failed:",o)}try{return window.top.location.href=e,!0}catch(o){console.warn("[M3U8 Capture] window.top.location.href failed:",o)}}const n=()=>{const o=window.Swal;o&&o.fire({icon:"info",title:a("ui.savedCopiedTitle"),html:`${a("ui.savedCopiedText")}<br><br><code class="mc-code">${y(e)}</code><br><br>${a("ui.openManually")}`,timer:4e3,showConfirmButton:!0,confirmButtonText:a("ui.ok")})};return lt(e).then(()=>n()).catch(()=>{const o=window.Swal;o&&o.fire({icon:"warning",title:a("ui.cannotCopyTitle"),html:`${a("ui.cannotCopyText")}<br><br><code class="mc-code">${y(e)}</code>`,confirmButtonText:a("ui.ok")})}),!1}function Le(e,t){V()}function V(){ke||(ke=!0,requestAnimationFrame(()=>{ke=!1,Ae()}))}function An(e){if(!e||e<=0)return"";const t=["B","KB","MB","GB"];let n=e,o=0;for(;n>=1024&&o<t.length-1;)n/=1024,o++;return`${n>=10||o===0?Math.round(n):n.toFixed(1)} ${t[o]}`}function In(e){return e==="M3U8"||e==="M3U"?"mc-tag m3u8":["MP4","MKV","AVI","MOV","WMV","FLV","WEBM","M4V","TS"].includes(e)?"mc-tag video":["MP3","M4A","AAC","FLAC","APE","WAV","OGG","WMA"].includes(e)?"mc-tag audio":"mc-tag"}function Pn(e,t){const n=document.createElement("div");return n.className="mc-item enter",n.setAttribute("data-key",e),n.innerHTML=`
            <div class="mc-item-head">
                <input type="checkbox" class="mc-check hidden">
                <span class="mc-item-title"></span>
                <span class="mc-tag"></span>
                <span class="mc-item-size"></span>
                <button type="button" class="mc-remove-btn" title="${a("ui.removeItem")}" aria-label="${a("ui.removeItem")}">${M.close}</button>
            </div>
            <div class="mc-item-url"></div>
            <div class="mc-actions">
                <button class="mc-btn primary m3u8-capture-download-btn">${M.download}<span class="mc-btn-label">${a("ui.download")}</span></button>
                <button class="mc-btn m3u8-capture-preview-btn">${M.play}<span>${a("ui.preview")}</span></button>
                <button class="mc-btn m3u8-capture-copy-btn">${M.copy}<span class="mc-copy-label">${a("ui.copy")}</span></button>
            </div>
        `,setTimeout(()=>n.classList.remove("enter"),320),_t(n,t),n.querySelector(".mc-check")?.addEventListener("change",o=>{o.target.checked?k.add(e):k.delete(e),Re()}),n.querySelector(".mc-remove-btn")?.addEventListener("click",o=>{o.stopPropagation(),Bn(e)}),n.querySelector(".m3u8-capture-download-btn")?.addEventListener("click",o=>{o.stopPropagation(),Lt([e])}),n.querySelector(".m3u8-capture-preview-btn")?.addEventListener("click",o=>{o.stopPropagation();const r=x.get(e);if(!r)return;const i=r.title||pt(qn()).trim();$t(`https://m3u8-player.lzw.me?from=capture&title=${encodeURIComponent(i)}&url=${encodeURIComponent(r.url)}`)}),n.querySelector(".m3u8-capture-copy-btn")?.addEventListener("click",async o=>{o.stopPropagation();const r=x.get(e);if(!r)return;const i=o.currentTarget,c=i.querySelector(".mc-copy-label"),l=c?.textContent||a("ui.copy");try{await lt(r.url),c&&(c.textContent=a("ui.copied")),i.classList.add("copied"),setTimeout(()=>{c&&(c.textContent=l),i.classList.remove("copied")},2e3)}catch{const d=window.Swal;if(!d)return;d.fire({icon:"error",title:a("ui.copyFailed"),text:a("ui.copyManually"),html:`<code class="mc-code">${y(r.url)}</code>`,confirmButtonText:a("ui.ok")})}}),n}function _t(e,t){const n=t.title||"",o=t.type.toUpperCase(),r=e.querySelector(".mc-item-title"),i=e.querySelector(".mc-tag"),c=e.querySelector(".mc-item-url");r&&(r.textContent=n||a("ui.unnamed"),r.setAttribute("title",n)),i&&(i.textContent=o,i.className=In(o)),c&&(c.textContent=t.url,c.setAttribute("title",t.url));const l=e.querySelector(".mc-item-size");l&&(l.textContent=An(t.size||0));const u=e.querySelector(".m3u8-capture-download-btn");if(u){u.setAttribute("data-url",encodeURIComponent(t.url)),u.setAttribute("data-title",encodeURIComponent(n));const s=u.querySelector(".mc-btn-label"),p=J()?a("ui.addToQueue"):a("ui.download");s?s.textContent=p:u.textContent=p}const d=e.querySelector(".mc-check");d&&(d.classList.toggle("hidden",!N),d.checked=k.has(e.getAttribute("data-key")||""))}function Ue(){return Array.from(x.entries()).filter(([,e])=>!(W&&e.type.toLowerCase()!==W||Se&&!`${e.title} ${e.url}`.toLowerCase().includes(Se))).sort((e,t)=>t[1].timestamp-e[1].timestamp).map(([e])=>e)}function Re(){if(!g)return;const e=g.querySelector("#m3u8-capture-batch"),t=g.querySelector("#m3u8-capture-selected-label");e?.classList.toggle("hidden",!N),t&&(t.textContent=a("ui.selected",{count:k.size}));const n=g.querySelector("#m3u8-capture-select-all");if(n){const o=Ue(),r=o.length>0&&o.every(i=>k.has(i));n.textContent=a(r?"ui.deselectAll":"ui.selectAll")}}function Hn(){const e=Array.from(k).filter(t=>x.has(t));if(e.length){if(!J()){window.Swal?.fire({icon:"info",title:a("ui.batchJumpHint"),text:a("ui.batchJumpText"),confirmButtonText:a("ui.gotIt")});return}Lt(e)}}function Lt(e){if(!e.length)return;if(J()){Ut(e);return}if(e.length!==1)return;const t=x.get(e[0]);if(!t)return;const n=et()?"&autoStart=1":"",o=n&&nt()?"&autoClose=1":"";let r=`${U()}/page/download?from=capture&action=new${n}${o}&url=${encodeURIComponent(t.url+(t.title?`|${t.title}`:""))}`;if(de()){const i=tn(t.headers,window.location.href);i&&(r+=`#headers=${i}`)}$t(r)}async function Ut(e){const t=e.map(p=>x.get(p)).filter(Boolean);if(!t.length)return;const n=window.Swal,o=await nn(t);if(!n)return;const r=o.results.map((p,f)=>({entry:p,key:e[f]})).filter(({entry:p})=>!p.ok||p.error),i=r.map(({key:p})=>p).filter(Boolean),c=o.results.length?i:e,l=o.results.length?r.length:t.length;if(!o.ok&&!i.length){await n.fire({icon:"error",title:a("ui.submitFailed"),text:o.message,confirmButtonText:a("ui.gotIt")});return}const u=r.slice(0,8).map(({entry:p})=>`<li><code>${y(p.url)}</code><br><span style="color:var(--mc-danger)">${y(p.error||a("ui.unknownError"))}</span></li>`).join(""),d=r.length>8?`<p class="mc-hint">${a("ui.moreFailed",{count:r.length-8})}</p>`:"",s=await n.fire({icon:l?"warning":"success",title:l?a("ui.partialFailed",{failed:l,total:t.length}):a("ui.submitted",{count:t.length}),html:`<div>
      <p>${y(o.message)}</p>
      ${u?`<ul style="max-height:10em;overflow-y:auto;padding-left:1.25em;list-style:disc;margin-top:10px;font-size:12px;">${u}</ul>`:""}
      ${d}
    </div>`,confirmButtonText:a("ui.gotIt"),showCancelButton:l>0,cancelButtonText:a("ui.retryFailed"),width:"560px"});l>0&&s.isDismissed&&s.dismiss===n.DismissReason?.cancel&&await Ut(c)}function Ae(){if(E||!x||!$e()||!g)return;Ce();const e=g.querySelector("#m3u8-capture-list"),t=g.querySelector("#m3u8-capture-empty"),n=g.querySelector("#m3u8-capture-empty-title"),o=g.querySelector("#m3u8-capture-empty-hint"),r=g.querySelector("#m3u8-capture-count"),i=g.querySelector("#m3u8-capture-type-filter");if(!e||!t||!r)return;const c=x.size.toString();if(r.textContent!==c&&(r.textContent=c,r.classList.remove("pop"),r.offsetWidth,r.classList.add("pop")),Re(),i){const s=[...new Set(Array.from(x.values()).map(f=>f.type.toLowerCase()))].sort(),p=Array.from(i.options).map(f=>f.value);if(s.join("|")!==p.slice(1).join("|")){i.innerHTML=`<option value="">${a("ui.allTypes")}</option>`;for(const f of s){const b=document.createElement("option");b.value=f,b.textContent=f.toUpperCase(),i.appendChild(b)}i.value=s.includes(W)?W:"",i.value!==W&&(W="")}}const l=Ue(),u=new Set(x.keys());for(const s of[...k])u.has(s)||k.delete(s);if(x.size===0){e.classList.add("hidden"),t.classList.remove("hidden"),n&&(n.textContent=a("ui.emptyTitle")),o&&(o.textContent=a("ui.emptyHint"));for(const s of H.values())s.remove();H.clear();return}if(l.length===0){e.classList.add("hidden"),t.classList.remove("hidden"),n&&(n.textContent=a("ui.noMatchTitle")),o&&(o.textContent=a("ui.noMatchHint"));for(const s of H.values())s.remove();Re();return}e.classList.remove("hidden"),t.classList.add("hidden");const d=new Set(l);for(const[s,p]of H)u.has(s)?d.has(s)||p.remove():(p.remove(),H.delete(s));l.forEach((s,p)=>{const f=x.get(s);let b=H.get(s);b?_t(b,f):(b=Pn(s,f),H.set(s,b)),e.children[p]!==b&&e.insertBefore(b,e.children[p]||null)})}var x=new Map;function A(e,t="",n={}){const o=_(e);if(!o||(e=Fn(o)||o,q(e)))return;const r=dt(e),i=x.get(r)||{},c=xn(t,wt(),i.title),l={...i.headers||{},...n},u=pt(c).trim(),d=On(e)||i.type||"";if(!At(i,{url:e,title:u,type:d,headers:l}))return;const s={timestamp:i.timestamp||Date.now(),url:e,pageUrl:window.location.href,title:u,type:d,headers:l};if(E){try{window.top.postMessage({type:"m3u8-capture-link",data:s},"*")}catch(p){console.warn("[M3U8 Capture] Failed to send link to top window:",p)}return}x.set(r,s),Le(r,s)}function Wn(e,t){const n=x.get(e);!n||!t||n.size===t||(n.size=t,Le(e,n))}function Bn(e){return x.delete(e)?(Le(e,void 0),!0):!1}function O(e){const t=_(e);if(!t)return!1;const n=t.toLowerCase();if(ct().test(n)||n.includes(".m3u8"))return!0;const o=it();if(o){for(const r of o.mediaUrlPatterns||[])try{if(new RegExp(r,"i").test(t))return!0}catch{}if(o.mediaExts?.length&&new RegExp(`\\.(${o.mediaExts.join("|")})(\\?|$|#)`,"i").test(n))return!0}return!1}function On(e){if(!e||typeof e!="string")return"media";const t=e.toLowerCase(),n=t.match(ct());if(n?.[1])return n[1].toLowerCase();const o=it();if(o?.mediaExts?.length){const r=t.match(new RegExp(`\\.(${o.mediaExts.join("|")})(\\?|$|#)`,"i"));if(r?.[1])return r[1].toLowerCase()}return/m3u8/i.test(t)?"m3u8":"media"}function qn(e=document){return wt(e)}function Fn(e){if(!e||typeof e!="string")return null;try{const t=new URL(e,window.location.href);for(const[n,o]of t.searchParams.entries())if(o&&O(o)){const r=_(o);if(r)return r}}catch{}return null}function Gn(){const e=XMLHttpRequest.prototype.open,t=XMLHttpRequest.prototype.setRequestHeader,n=new WeakMap,o=new WeakMap;XMLHttpRequest.prototype.open=function(i,c,l,u,d){const s=o.get(this);s&&(this.removeEventListener("load",s),o.delete(this));const p=_(typeof c=="string"?c:c.toString());if(p&&O(p)){n.set(this,{});const f=()=>{if(this.status>=200&&this.status<300){const b=n.get(this)||{},h=ee(b);A(p,"",h)}o.delete(this)};o.set(this,f),this.addEventListener("load",f,{once:!0})}return e.call(this,i,c,l??!0,u,d)},XMLHttpRequest.prototype.setRequestHeader=function(i,c){const l=n.get(this)||{};return l[i]=c,n.set(this,l),t.call(this,i,c)};const r=window.fetch;window.fetch=function(i,c){const l=typeof i=="string"?i:i instanceof URL?i.href:i&&typeof i=="object"&&"url"in i?i.url:"",u=_(l);if(u&&O(u)){let d={};return c?.headers&&(c.headers instanceof Headers?c.headers.forEach((s,p)=>{d[p]=s}):Array.isArray(c.headers)?c.headers.forEach(([s,p])=>{d[s]=p}):d=c.headers),i instanceof Request&&i.headers.forEach((s,p)=>{d[p]=s}),r.call(this,i,c).then(s=>(s.ok&&A(u,"",ee(d)),s))}return r.call(this,i,c)}}function zn(){if(typeof PerformanceObserver>"u")return;const e=n=>{const o=_(n.name);if(!o||!O(o))return;A(o);const r=n.encodedBodySize||n.transferSize;r>0&&Wn(dt(o),r)};try{performance.getEntriesByType("resource").forEach(n=>e(n))}catch{}const t=new PerformanceObserver(n=>{for(const o of n.getEntries())e(o)});try{t.observe({entryTypes:["resource"]})}catch{console.warn("[M3U8 Capture] PerformanceObserver not supported")}}function Q(){if(document.querySelectorAll("video").forEach(e=>{const t=e.getAttribute("title")||"";for(const n of[e.currentSrc,e.src]){const o=_(n);o&&O(o)&&A(o,t)}e.querySelectorAll("source").forEach(n=>{const o=_(n.src||n.getAttribute("src"));o&&O(o)&&A(o,t)})}),document.querySelectorAll("a[href]").forEach(e=>{const t=e.getAttribute("href"),n=_(t);n&&O(n)&&A(n,e.textContent||"")}),document.body){const e=ue().join("|"),t=new RegExp(`https?:\\/\\/[^\\s"'<>]+\\.(${e})(\\?[^\\s"'<>]*)?`,"gi"),n=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{acceptNode:r=>(r.textContent||"").includes("http")?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT});let o;for(;o=n.nextNode();){const r=o.textContent||"";t.lastIndex=0;let i;for(;(i=t.exec(r))!==null;)A(i[0])}}}function Dn(){if(q())return;E||window.addEventListener("message",n=>{if(n.data&&n.data.type==="m3u8-capture-link"&&n.data.data){const o=n.data.data;A(o.url,o.title,o.headers)}}),Gn(),zn(),cn().then(n=>{n&&document.body&&!q()&&Q()});const e=()=>{if(!q()){if(E)return Q();document.body&&(Q(),x.size>0&&Ae())}};document.readyState==="loading"?document.addEventListener("DOMContentLoaded",e):setTimeout(e,100);let t=location.href;new MutationObserver(()=>{const n=location.href;if(n!==t){if(t=n,q()){Me();return}setTimeout(()=>Q(),1e3)}}).observe(document,{subtree:!0,childList:!0}),setInterval(()=>{document.body&&!q()&&Q()},5e3),!E&&typeof GM_registerMenuCommand=="function"&&GM_registerMenuCommand(a("main.menuImport"),()=>{_e()})}Dn()})();
