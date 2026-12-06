/**
 * SSR 阶段的 per-page SEO 元信息。
 *
 * index.html 里的 <title> / meta description / og:* 是站点级静态值,
 * 而 useDocumentTitle 只在客户端 useEffect 里修改它们——不执行 JS 的爬虫
 * (搜索引擎、社交分享抓取器)看到的每个页面都是同一套元信息。
 * 这里在服务端按 envelope.page 派生出页面级元信息,直接替换进 <head>:
 *  - title / meta description / og:title / og:description / og:type / og:url
 *  - canonical
 *  - JSON-LD 结构化数据(题目等详情页)
 *  - 数据缺失的详情页输出 noindex,避免软 404 被收录
 */
import { getSiteConfig } from '../hooks/useSiteConfig';
import type { SSRDataEnvelope } from './hydrate';

export interface SeoData {
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  ogType: string;
  canonical: string;
  robots: string;
  jsonLd: Record<string, unknown> | null;
}

const LIST_TITLES: Record<string, string> = {
  problemList: '题目列表',
  problemLists: '题单',
  problemListDetail: '题单详情',
  contests: '比赛',
  contestDetail: '比赛详情',
  rankings: '排行榜',
  blogs: '博客',
  solutions: '题解',
  discussions: '讨论',
  announcements: '公告',
  training: '训练',
  trainingDetail: '训练计划',
  teams: '团队',
  teamDetail: '团队空间',
  tickets: '工单',
  collections: '收藏',
  favorites: '收藏夹',
  search: '搜索',
  submissions: '提交记录',
  templates: '代码模板',
  notifications: '通知',
  messages: '私信',
};

function escapeHtml(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** markdown / HTML 转成适合 meta description 的纯文本。 */
function toPlainText(src: unknown, maxLen = 160): string {
  if (typeof src !== 'string' || !src) return '';
  const s = src
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_~|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > maxLen ? `${s.slice(0, maxLen).trimEnd()}…` : s;
}

function tagsOf(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((x): x is string => typeof x === 'string');
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === 'string');
    } catch { /* 非 JSON,按逗号分隔 */ }
    return raw.split(',').map((x) => x.trim()).filter(Boolean);
  }
  return [];
}

/** 从 envelope 提取页面级 SEO 信息;origin 为当前请求的站点根地址。 */
export function buildSeoData(envelope: SSRDataEnvelope, origin: string): SeoData {
  const site = getSiteConfig().site || {};
  const siteName: string = site.name || 'OJ System';
  const defaultDescription = '在线判题系统，支持编程题目提交评测、竞赛、讨论、题解等功能';
  const path: string = envelope.path || '/';
  const canonical = origin.replace(/\/$/, '') + path;
  const page = (envelope.page || {}) as Record<string, any>;
  const pageKey = Object.keys(page)[0] || '';

  let title = `${siteName} - Online Judge`;
  let description = defaultDescription;
  let ogType = 'website';
  let robots = 'index, follow';
  let jsonLd: Record<string, unknown> | null = null;

  const detail = (key: string, ...fields: string[]): any => {
    const holder = page[key];
    if (!holder) return null;
    for (const f of fields) {
      const v = holder[f];
      if (v && typeof v === 'object') return v[f] && typeof v[f] === 'object' ? v[f] : v;
    }
    return null;
  };

  if (pageKey === 'problemDetail') {
    const problem = page.problemDetail?.problem?.problem ?? null;
    if (problem?.title) {
      title = `${problem.title} - ${siteName}`;
      description = toPlainText(problem.description) || `${problem.title} 的题目详情、输入输出格式、样例与在线评测`;
      ogType = 'article';
      const tags = tagsOf(problem.tags);
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'TechArticle',
        headline: problem.title,
        description,
        url: canonical,
        inLanguage: 'zh-CN',
        isPartOf: { '@type': 'WebSite', name: siteName, url: origin.replace(/\/$/, '') },
        ...(tags.length ? { keywords: tags.join(', ') } : {}),
        ...(problem.difficulty ? { educationalLevel: problem.difficulty } : {}),
        ...(problem.created_at ? { datePublished: problem.created_at } : {}),
        ...(problem.updated_at ? { dateModified: problem.updated_at } : {}),
      };
    } else {
      robots = 'noindex, nofollow';
      title = `题目不存在 - ${siteName}`;
    }
  } else if (pageKey === 'blogDetail' || pageKey === 'solutionDetail' || pageKey === 'discussionDetail') {
    const holderKey = pageKey === 'blogDetail' ? 'blog' : pageKey === 'solutionDetail' ? 'solution' : 'discussion';
    const item = detail(pageKey, holderKey);
    const articleTitle = item?.title;
    if (articleTitle) {
      title = `${articleTitle} - ${siteName}`;
      description = toPlainText(item.content || item.summary || item.description) || `${articleTitle} - ${siteName}`;
      ogType = 'article';
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: articleTitle,
        description,
        url: canonical,
        inLanguage: 'zh-CN',
        isPartOf: { '@type': 'WebSite', name: siteName, url: origin.replace(/\/$/, '') },
        ...(item.created_at ? { datePublished: item.created_at } : {}),
        ...(item.updated_at ? { dateModified: item.updated_at } : {}),
      };
    } else {
      robots = 'noindex, nofollow';
    }
  } else if (pageKey === 'contestDetail') {
    const contest = detail('contestDetail', 'contest');
    if (contest?.title) {
      title = `${contest.title} - ${siteName}`;
      description = toPlainText(contest.description) || `${contest.title} 比赛详情与排行榜`;
      ogType = 'article';
    } else {
      robots = 'noindex, nofollow';
    }
  } else if (pageKey === 'customPage') {
    const custom = detail('customPage', 'page');
    if (custom?.title) {
      title = `${custom.title} - ${siteName}`;
      description = toPlainText(custom.content) || `${custom.title} - ${siteName}`;
    }
  } else if (pageKey === 'profile') {
    const profile = detail('profile', 'user');
    if (profile?.username) title = `${profile.username} - ${siteName}`;
  } else if (LIST_TITLES[pageKey]) {
    title = `${LIST_TITLES[pageKey]} - ${siteName}`;
  }

  return {
    title,
    description,
    ogTitle: title,
    ogDescription: description,
    ogType,
    canonical,
    robots,
    jsonLd,
  };
}

function replaceMetaContent(html: string, attr: 'name' | 'property', key: string, value: string): string {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(<meta[^>]*${attr}="${escapedKey}"[^>]*content=")[^"]*(")`, 'i');
  if (re.test(html)) {
    return html.replace(re, (_m, before, after) => before + escapeHtml(value) + after);
  }
  return html.replace('</head>', `  <meta ${attr}="${key}" content="${escapeHtml(value)}" />\n  </head>`);
}

/** 把 SEO 元信息写进 index.html 模板的 <head>。 */
export function injectSeoIntoHead(html: string, seo: SeoData, siteName: string): string {
  let out = html;
  out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(seo.title)}</title>`);
  out = replaceMetaContent(out, 'name', 'description', seo.description);
  out = replaceMetaContent(out, 'name', 'robots', seo.robots);
  out = replaceMetaContent(out, 'property', 'og:title', seo.ogTitle);
  out = replaceMetaContent(out, 'property', 'og:description', seo.ogDescription);
  out = replaceMetaContent(out, 'property', 'og:type', seo.ogType);

  const tags = [
    `<link rel="canonical" href="${escapeHtml(seo.canonical)}" />`,
    `<meta property="og:url" content="${escapeHtml(seo.canonical)}" />`,
    `<meta property="og:site_name" content="${escapeHtml(siteName)}" />`,
  ];
  if (seo.jsonLd) {
    // JSON-LD 是数据块而非可执行脚本,与 __SSR_DATA__ 一样不受 CSP script-src 限制。
    const json = JSON.stringify(seo.jsonLd).replace(/</g, '\\u003c');
    tags.push(`<script type="application/ld+json">${json}</script>`);
  }
  return out.replace('</head>', `  ${tags.join('\n  ')}\n  </head>`);
}
