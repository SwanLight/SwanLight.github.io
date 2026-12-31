// ============================================================================
// SWAN Lab · 极简零运维扩展配置（Giscus 文章评论 + 访客地区/文章阅读统计）
// ============================================================================
// 默认留空时页面完全静默、不发起任何第三方请求、不显示占位报错框；
// 填入下方对应 ID 并更新到 GitHub Pages 后即可立即生效。

export const SITE_INTEGRATIONS = {
  // 1. Giscus 评论系统（基于 GitHub Discussions，免费零数据库）
  // 三步获取 ID（约 2 分钟）：
  //   ① 打开 https://github.com/SwanLight/SwanLight.github.io/settings 勾选开启 "Discussions"
  //   ② 打开 https://github.com/apps/giscus 点 Install，仅授权给 SwanLight.github.io 这一个仓库
  //   ③ 打开 https://giscus.app/zh-CN 输入仓库名 SwanLight/SwanLight.github.io，
  //      页面底部会自动生成 data-repo-id 和 data-category-id，复制填入下方两项即可：
  giscus: {
    repo: 'SwanLight/SwanLight.github.io',
    repoId: 'R_kgDOPl4Ykg',          // 例如: 'R_kgDOxxxxxx'
    category: 'Announcements',
    categoryId: 'DIC_kwDOPl4Yks4DO1ZB',      // 例如: 'DIC_kwDOxxxxxx'
    theme: 'light',
    lang: 'zh-CN'
  },

  // 2. 访客国家/城市位置与单篇文章阅读统计（任选其一填入 ID 即可，也可同时填写）
  //   - 推荐 A：Umami Cloud 免费版（https://cloud.umami.is 添加域名 swanlight.github.io 后复制 Website ID，防广告拦截效果更好）
  //   - 推荐 B：Google Analytics 4（https://analytics.google.com 创建媒体资源后复制 G- 开头的衡量 ID，城市级地图与实时访客最详细）
  analytics: {
    umamiWebsiteId: '',  // 例如: 'a1b2c3d4-5678-90ab-cdef-1234567890ab'
    umamiScriptUrl: 'https://cloud.umami.is/script.js',
    gaMeasurementId: 'G-2J574EE54D'  // 例如: 'G-XXXXXXXXXX'
  }
};

function activeConfig() {
  const ov = globalThis.__SWAN_INTEGRATIONS__;
  if (!ov) return SITE_INTEGRATIONS;
  return {
    giscus: { ...SITE_INTEGRATIONS.giscus, ...(ov.giscus || {}) },
    analytics: { ...SITE_INTEGRATIONS.analytics, ...(ov.analytics || {}) }
  };
}

// --- A. 哈希路由虚拟页面上报（精准区分每个星球栏目与每一篇具体文章） ---
let analyticsBooted = false;
let umamiReady = false;
const umamiQueue = [];
let lastTrackedKey = '';

function bootAnalytics() {
  if (analyticsBooted) return;
  const { umamiWebsiteId, umamiScriptUrl, gaMeasurementId } = activeConfig().analytics;
  if (!umamiWebsiteId && !gaMeasurementId) return;
  analyticsBooted = true;

  if (umamiWebsiteId && /^[\w-]{16,64}$/.test(umamiWebsiteId)) {
    const s = document.createElement('script');
    s.defer = true;
    s.src = umamiScriptUrl || 'https://cloud.umami.is/script.js';
    s.dataset.websiteId = umamiWebsiteId;
    s.dataset.autoTrack = 'false';
    s.onload = () => {
      umamiReady = true;
      while (umamiQueue.length) sendUmami(umamiQueue.shift());
    };
    document.head.append(s);
  }

  if (gaMeasurementId && /^G-[A-Z0-9]+$/i.test(gaMeasurementId)) {
    globalThis.dataLayer = globalThis.dataLayer || [];
    globalThis.gtag = globalThis.gtag || function gtag() { globalThis.dataLayer.push(arguments); };
    globalThis.gtag('js', new Date());
    globalThis.gtag('config', gaMeasurementId, { send_page_view: false });
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(gaMeasurementId);
    document.head.append(s);
  }
}

function sendUmami({ path, title }) {
  if (typeof globalThis.umami?.track === 'function') {
    globalThis.umami.track(props => ({ ...props, url: path, title }));
  }
}

export function trackVirtualView(path, title) {
  const { umamiWebsiteId, gaMeasurementId } = activeConfig().analytics;
  if (!umamiWebsiteId && !gaMeasurementId) return;
  bootAnalytics();

  const key = path + '\u0000' + title;
  if (key === lastTrackedKey) return;
  lastTrackedKey = key;

  if (Array.isArray(globalThis.__SWAN_TRACKED_VIEWS__)) {
    globalThis.__SWAN_TRACKED_VIEWS__.push({ path, title });
  }

  if (umamiWebsiteId) {
    if (umamiReady || typeof globalThis.umami?.track === 'function') sendUmami({ path, title });
    else umamiQueue.push({ path, title });
  }

  if (gaMeasurementId && typeof globalThis.gtag === 'function') {
    globalThis.gtag('event', 'page_view', {
      page_path: path,
      page_title: title,
      page_location: location.href
    });
  }
}

function trackNonArticleRoute() {
  const raw = location.hash.slice(1);
  const [section, postId] = raw.split('/');
  // 单篇文章页等待 posts.js 拉取真实文章标题并触发 swan:article 后再上报，避免标题不准或重复计数
  if (section && postId) return;
  const virtualPath = section ? '/#' + section : '/';
  requestAnimationFrame(() => trackVirtualView(virtualPath, document.title));
}

// --- B. 单篇文章独立 Giscus 评论挂载（按 section/postId 精确隔离每篇文章的评论串） ---
export function mountArticleComments({ id, section, host }) {
  if (document.getElementById('editor') || !host || !id) return;
  host.parentElement?.querySelectorAll('.story-comments').forEach(el => el.remove());

  const g = activeConfig().giscus;
  if (!g.repo || !g.repoId || !g.categoryId) return;

  const box = document.createElement('section');
  box.className = 'story-comments';
  box.setAttribute('aria-label', '文章评论');

  const head = document.createElement('div');
  head.className = 'story-comments-head';
  const h3 = document.createElement('h3');
  h3.textContent = '评论';
  const note = document.createElement('span');
  note.textContent = '通过 GitHub 账号登录留言';
  head.append(h3, note);

  const thread = document.createElement('div');
  thread.className = 'giscus-thread';

  const script = document.createElement('script');
  script.src = 'https://giscus.app/client.js';
  script.async = true;
  script.crossOrigin = 'anonymous';
  script.setAttribute('data-repo', g.repo);
  script.setAttribute('data-repo-id', g.repoId);
  script.setAttribute('data-category', g.category || 'Announcements');
  script.setAttribute('data-category-id', g.categoryId);
  // 关键：主页采用 #section/id 哈希路由，必须使用 specific + 唯一文章标识，确保每篇文章拥有独立评论区！
  script.setAttribute('data-mapping', 'specific');
  script.setAttribute('data-term', `${section}/${id}`);
  script.setAttribute('data-strict', '1');
  script.setAttribute('data-reactions-enabled', '1');
  script.setAttribute('data-emit-metadata', '0');
  script.setAttribute('data-input-position', 'top');
  script.setAttribute('data-theme', g.theme || 'light');
  script.setAttribute('data-lang', g.lang || 'zh-CN');
  script.setAttribute('data-loading', 'lazy');

  thread.append(script);
  box.append(head, thread);
  host.after(box);
}

if (typeof window !== 'undefined' && !document.getElementById('editor')) {
  window.addEventListener('hashchange', trackNonArticleRoute);
  window.addEventListener('swan:article', e => {
    const { id, title, section, element } = e.detail || {};
    if (!id || !section) return;
    trackVirtualView(`/#${section}/${id}`, `${title} · Haoyang Li`);
    mountArticleComments({ id, section, host: element });
  });
  trackNonArticleRoute();
}
