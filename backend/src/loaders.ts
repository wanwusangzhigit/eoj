/**
 * SSR 数据加载器:按路由调用现有 API 拿首屏数据。
 *
 * 用 app.request() 直接在 Worker 进程内调用 Hono 路由(无网络开销、无子请求计数),
 * 复用 routes/*.ts 已实现的全部业务逻辑与认证检查。
 *
 * 加载器签名:
 *   (ctx) => Promise<Record<string, unknown>>
 *
 * 返回的对象会被序列化进 window.__SSR_DATA__.page[pageKey],
 * 页面通过 useSSRData(pageKey, fetcher) 消费。
 *
 * 路由匹配说明:仅匹配路径名(忽略 query),loader 自己再解析需要的参数。
 * 未匹配到 loader 的路径会返回 null,触发后端只渲染 SPA 壳子(等同纯 CSR)。
 */
import type { Hono } from 'hono';
import type { AppType } from './types';
import { verifyJWT } from './utils/jwt';
import { getEffectivePermissions } from './utils/permissions';
import { getAuthTokenFromRequest, readCookie } from './utils/cookie';

export interface LoaderCtx {
  app: Hono<AppType>;
  env: AppType['Bindings'];
  /** 已认证的用户(payload),未登录时为 null */
  user: Awaited<ReturnType<typeof resolveUserFromRequest>>;
  /** 当前请求的 URL(包含 pathname + search) */
  url: URL;
  /** 原始请求,用于把 cookie 等头透传给 sub-request */
  originalRequest: Request;
}

async function callApi<T = unknown>(
  ctx: LoaderCtx,
  pathAndQuery: string,
  init?: RequestInit,
): Promise<T | null> {
  try {
    // 透传 cookie 让子请求继承认证状态(API 中间件会从 cookie 取 token)
    const headers = new Headers(init?.headers);
    const cookie = ctx.originalRequest.headers.get('Cookie');
    if (cookie) headers.set('Cookie', cookie);
    headers.delete('authorization'); // 避免与 cookie 重复
    const res = await ctx.app.request(
      pathAndQuery,
      { ...init, headers },
      ctx.env,
    );
    if (!res.ok) return null;
    const body = (await res.json()) as { success: boolean; data?: T; error?: unknown };
    if (!body.success || body.data === undefined) return null;
    return body.data;
  } catch {
    return null;
  }
}

/** 解析当前请求的认证用户(基于 cookie 或 Authorization 头) */
async function resolveUserFromRequest(ctx: { env: AppType['Bindings']; originalRequest: Request }) {
  const token = getAuthTokenFromRequest(ctx.originalRequest as any);
  if (!token) return null;
  try {
    const payload = await verifyJWT(token, ctx.env.JWT_SECRET, (ctx.env as any).JWT_SECRET_PREVIOUS);
    if (!payload) return null;
    const row: any = await ctx.env.DB.prepare('SELECT banned FROM users WHERE id = ?')
      .bind(payload.userId).first();
    if (!row || row.banned === 1) return null;
    return payload;
  } catch {
    return null;
  }
}

// ── 路由 → loader 映射表 ──
// 列表中每条用 [pathPattern, pageKey, loaderFn] 三元组描述。
// pathPattern 为精确字符串或一个返回 boolean 的函数。
type PathMatcher = string | ((pathname: string) => boolean);
type LoaderFn = (ctx: LoaderCtx) => Promise<Record<string, unknown> | null>;

interface LoaderEntry {
  match: PathMatcher;
  pageKey: string;
  load: LoaderFn;
}

const ENTRIES: LoaderEntry[] = [
  // ──── 公共首页 ────
  {
    match: (p) => p === '/',
    pageKey: 'home',
    load: async (ctx) => {
      const [problems, contests, lists, discussions, rankings, dailyProblem] = await Promise.all([
        callApi(ctx, '/api/v1/problems?page=1&pageSize=5'),
        callApi(ctx, '/api/v1/contests?page=1&pageSize=5'),
        callApi(ctx, '/api/v1/lists?page=1&pageSize=5'),
        callApi(ctx, '/api/v1/discussions?page=1&pageSize=5'),
        callApi(ctx, '/api/v1/rankings?limit=10'),
        callApi(ctx, '/api/v1/problems/daily'),
      ]);
      const data: Record<string, unknown> = {
        problems, contests, lists, discussions, rankings, dailyProblem,
      };
      // 已登录用户额外的个性化数据
      if (ctx.user) {
        const [recommendations, route] = await Promise.all([
          callApi(ctx, '/api/v1/problems/recommended?limit=6'),
          callApi(ctx, '/api/v1/problems/route?limit=5'),
        ]);
        data.recommendations = recommendations;
        data.route = route;
      }
      return data;
    },
  },

  // ──── 题目列表 ────
  {
    match: (p) => p === '/problems',
    pageKey: 'problemList',
    load: async (ctx) => {
      const qs = ctx.url.search || '';
      const [problemsRes, tagsRes] = await Promise.all([
        callApi(ctx, `/api/v1/problems?page=1&pageSize=20${qs.replace(/^\?/, '&')}`),
        callApi(ctx, '/api/v1/tags/problem'),
      ]);
      const data: Record<string, unknown> = {
        problems: problemsRes,
        tags: tagsRes,
      };
      if (ctx.user) {
        data.userSolved = await callApi(ctx, '/api/v1/submissions/me/solved');
      }
      return data;
    },
  },

  // ──── 题目详情 ────
  {
    match: (p) => /^\/problems\/[^/]+$/.test(p),
    pageKey: 'problemDetail',
    load: async (ctx) => {
      const slug = ctx.url.pathname.split('/')[2];
      const [problem, related, languages, trend] = await Promise.all([
        callApi(ctx, `/api/v1/problems/${encodeURIComponent(slug)}`),
        callApi(ctx, `/api/v1/problems/${encodeURIComponent(slug)}/related`),
        callApi(ctx, `/api/v1/problems/${encodeURIComponent(slug)}/languages`),
        callApi(ctx, `/api/v1/problems/${encodeURIComponent(slug)}/trend`),
      ]);
      const data: Record<string, unknown> = { problem, related, languages, trend };
      if (ctx.user && problem) {
        const pid = (problem as any)?.problem?.id;
        if (pid) {
          const [fav, status, submissions] = await Promise.all([
            callApi(ctx, `/api/v1/problems/${encodeURIComponent(slug)}/favorite`),
            callApi(ctx, `/api/v1/problems/${encodeURIComponent(slug)}/status`),
            callApi(ctx, `/api/v1/submissions?problem_id=${pid}&pageSize=5`),
          ]);
          data.favorite = fav;
          data.status = status;
          data.submissions = submissions;
        }
      }
      return data;
    },
  },

  // ──── 比赛列表 ────
  {
    match: (p) => p === '/matches',
    pageKey: 'contests',
    load: async (ctx) => callApi(ctx, '/api/v1/contests?page=1&pageSize=20'),
  },

  // ──── 比赛详情 ────
  {
    match: (p) => /^\/match\/[^/]+$/.test(p),
    pageKey: 'contestDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      const contest = await callApi(ctx, `/api/v1/contests/${id}`);
      const data: Record<string, unknown> = { contest };
      if (contest) {
        const [announcements, clarifications] = await Promise.all([
          callApi(ctx, `/api/v1/contests/${id}/announcements`),
          ctx.user ? callApi(ctx, `/api/v1/contests/${id}/clarifications`) : null,
        ]);
        data.announcements = announcements;
        data.clarifications = clarifications;
      }
      return data;
    },
  },

  // ──── 排行榜 ────
  {
    match: (p) => p === '/rankings',
    pageKey: 'rankings',
    load: async (ctx) => callApi(ctx, '/api/v1/rankings?limit=100'),
  },

  // ──── 用户主页 / profile ────
  // 注意:loader 返回值会被 runPageLoader 按 pageKey 包装一层,
  // 即 envelope.page = { profile: <本 loader 返回值> }。
  // 因此前端 Profile.tsx 通过 useSSRPage('profile') 拿到本 loader 返回值,
  // 用 ssr?.profile 访问其中的 profile 字段。
  {
    match: (p) => p === '/profile' || /^\/users\/[^/]+$/.test(p),
    pageKey: 'profile',
    load: async (ctx) => {
      // /users/:id 他人主页用公开端点;/profile(本人主页)用鉴权端点
      const userId = ctx.url.pathname.startsWith('/users/')
        ? ctx.url.pathname.split('/')[2]
        : undefined;
      const path = userId
        ? `/api/v1/users/${encodeURIComponent(userId)}`
        : '/api/v1/users/profile';
      return {
        profile: await callApi(ctx, path),
      };
    },
  },

  // ──── 题单列表 ────
  {
    match: (p) => p === '/lists',
    pageKey: 'problemLists',
    load: async (ctx) => callApi(ctx, '/api/v1/lists?page=1&pageSize=20'),
  },

  // ──── 题单详情 ────
  {
    match: (p) => /^\/lists\/[^/]+$/.test(p),
    pageKey: 'problemListDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      return { list: await callApi(ctx, `/api/v1/lists/${id}`) };
    },
  },

  // ──── 题解列表 ────
  {
    match: (p) => p === '/solutions/all' || p === '/solutions',
    pageKey: 'solutions',
    load: async (ctx) => callApi(ctx, '/api/v1/solutions?page=1&pageSize=20'),
  },

  // ──── 题解详情 ────
  {
    match: (p) => /^\/solutions\/[^/]+$/.test(p),
    pageKey: 'solutionDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      return { solution: await callApi(ctx, `/api/v1/solutions/${id}`) };
    },
  },

  // ──── 讨论列表 ────
  {
    match: (p) => p === '/discussions/all' || p === '/discussions',
    pageKey: 'discussions',
    load: async (ctx) => callApi(ctx, '/api/v1/discussions?page=1&pageSize=20'),
  },

  // ──── 讨论详情 ────
  {
    match: (p) => /^\/discussions\/[^/]+$/.test(p),
    pageKey: 'discussionDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      return { discussion: await callApi(ctx, `/api/v1/discussions/${id}`) };
    },
  },

  // ──── 博客列表 ────
  {
    match: (p) => p === '/blogs',
    pageKey: 'blogs',
    load: async (ctx) => callApi(ctx, '/api/v1/blogs?page=1&pageSize=20'),
  },

  // ──── 博客详情 ────
  {
    match: (p) => /^\/blogs\/[^/]+$/.test(p),
    pageKey: 'blogDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      return { blog: await callApi(ctx, `/api/v1/blogs/${id}`) };
    },
  },

  // ──── 工单列表 ────
  {
    match: (p) => p === '/tickets',
    pageKey: 'tickets',
    load: async (ctx) => callApi(ctx, '/api/v1/tickets?page=1&pageSize=20'),
  },

  // ──── 工单详情 ────
  {
    match: (p) => /^\/tickets\/[^/]+$/.test(p),
    pageKey: 'ticketDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      return { ticket: await callApi(ctx, `/api/v1/tickets/${id}`) };
    },
  },

  // ──── 公告 ────
  {
    match: (p) => p === '/announcements',
    pageKey: 'announcements',
    load: async (ctx) => callApi(ctx, '/api/v1/announcements?page=1&pageSize=20'),
  },

  // ──── 训练 ────
  {
    match: (p) => p === '/training',
    pageKey: 'training',
    load: async (ctx) => callApi(ctx, '/api/v1/training?page=1&pageSize=20'),
  },

  // ──── 搜索 ────
  {
    match: (p) => p === '/search',
    pageKey: 'search',
    load: async (ctx) => {
      const q = ctx.url.searchParams.get('q') || '';
      if (!q) return { results: null };
      return { results: await callApi(ctx, `/api/v1/search?q=${encodeURIComponent(q)}&limit=20`) };
    },
  },

  // ──── 自定义页面 ────
  {
    match: (p) => /^\/page\/[^/]+$/.test(p),
    pageKey: 'customPage',
    load: async (ctx) => {
      const slug = ctx.url.pathname.split('/')[2];
      return { page: await callApi(ctx, `/api/v1/pages/${encodeURIComponent(slug)}`) };
    },
  },

  // ──── 比赛题目详情(contest problem 变体)── /match/:id/problem/:problemId
  // 数据结构与 problemDetail 一致(problem.problem),供 ProblemDetail 统一消费。
  {
    match: (p) => /^\/match\/[^/]+\/problem\/[^/]+$/.test(p),
    pageKey: 'problemDetail',
    load: async (ctx) => {
      const [, , contestId, , problemId] = ctx.url.pathname.split('/');
      const problem = await callApi(ctx, `/api/v1/contests/${contestId}/problems/${problemId}`);
      return { problem, related: null, languages: null, trend: null, favorite: null, status: null, submissions: null };
    },
  },

  // ──── 队伍题目详情 / 队伍比赛题目详情 ────
  // 数据结构与 problemDetail 一致,供共享用途。返回 {problem, ...} 形状。
  {
    match: (p) => /^\/team\/[^/]+\/(problem\/[^/]+|match\/[^/]+\/problem\/[^/]+)$/.test(p),
    pageKey: 'problemDetail',
    load: async (ctx) => {
      const parts = ctx.url.pathname.split('/').filter(Boolean);
      const teamSlug = parts[1];
      let problem = null;
      if (parts[2] === 'problem') {
        const problemId = parts[3];
        problem = await callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}/problems/${problemId}`);
      } else if (parts[2] === 'match' && parts[4] === 'problem') {
        const contestId = parts[3];
        const problemId = parts[5];
        problem = await callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}/contests/${contestId}/problems/${problemId}`);
      }
      return { problem, related: null, languages: null, trend: null, favorite: null, status: null, submissions: null };
    },
  },
  {
    match: (p) => /^\/team\/[^/]+$/.test(p),
    pageKey: 'teamDetail',
    load: async (ctx) => {
      const teamSlug = decodeURIComponent(ctx.url.pathname.split('/')[2]);
      const [team, members, problemSets, contests] = await Promise.all([
        callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}`),
        callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}/members`),
        callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}/problem-sets`),
        callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}/contests`),
      ]);
      return { team, members, problemSets, contests };
    },
  },

  // ──── 队伍比赛详情(team contest,不是题目)── /team/:teamId/match/:matchId
  {
    match: (p) => /^\/team\/[^/]+\/match\/[^/]+$/.test(p),
    pageKey: 'teamContest',
    load: async (ctx) => {
      const parts = ctx.url.pathname.split('/').filter(Boolean);
      const teamSlug = parts[1];
      const contestId = parts[3];
      const [team, contest] = await Promise.all([
        callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}`),
        callApi(ctx, `/api/v1/teams/${encodeURIComponent(teamSlug)}/contests/${contestId}`),
      ]);
      return { team, contest };
    },
  },

  // ──── 队伍列表页 ────
  {
    match: (p) => p === '/teams',
    pageKey: 'teams',
    load: async (ctx) => callApi(ctx, '/api/v1/teams?page=1&pageSize=20'),
  },

  // ──── 训练详情 ────
  {
    match: (p) => /^\/training\/[^/]+$/.test(p),
    pageKey: 'trainingDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      return { plan: await callApi(ctx, `/api/v1/training/${id}`) };
    },
  },

  // ──── 收藏夹(登录)──
  {
    match: (p) => p === '/favorites',
    pageKey: 'favorites',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { favorites: await callApi(ctx, '/api/v1/problems/user/favorites?pageSize=20') };
    },
  },

  // ──── 收藏集列表 / 收藏集详情 ────
  // Collections.tsx 对 /collections 与 /collections/:id 复用同一管理组件(不使用 :id),
  // 统一注入 pageKey 'collections',避免 detail 数据写入组件不读取的键。
  {
    match: (p) => p === '/collections' || /^\/collections\/[^/]+$/.test(p),
    pageKey: 'collections',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { collections: await callApi(ctx, '/api/v1/collections') };
    },
  },

  // ──── 代码模板 ────
  {
    match: (p) => p === '/templates',
    pageKey: 'templates',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { templates: await callApi(ctx, '/api/v1/templates') };
    },
  },

  // ──── 我的文件 ────
  {
    match: (p) => p === '/my-files',
    pageKey: 'myFiles',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { uploads: await callApi(ctx, '/api/v1/uploads') };
    },
  },

  // ──── 通知 ────
  {
    match: (p) => p === '/notifications',
    pageKey: 'notifications',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { notifications: await callApi(ctx, '/api/v1/notifications?page=1&pageSize=20') };
    },
  },

  // ──── 消息中心 ────
  {
    match: (p) => p === '/messages' || /^\/messages\/[^/]+$/.test(p),
    pageKey: 'messages',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { conversations: await callApi(ctx, '/api/v1/messages/conversations?page=1&pageSize=20') };
    },
  },

  // ──── 用户设置 ────
  {
    match: (p) => p === '/settings',
    pageKey: 'userSettingsPage',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { settings: await callApi(ctx, '/api/v1/user/settings') };
    },
  },

  // ──── AI 助手 ────
  {
    match: (p) => p === '/ai',
    pageKey: 'ai',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { status: await callApi(ctx, '/api/v1/ai/status') };
    },
  },

  // ──── 错题本 ────
  {
    match: (p) => p === '/wrong-problems',
    pageKey: 'wrongProblems',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { problems: await callApi(ctx, '/api/v1/users/wrong-problems?pageSize=20') };
    },
  },

  // ──── 年度报告 ────
  {
    match: (p) => p === '/annual-report',
    pageKey: 'annualReport',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { report: await callApi(ctx, '/api/v1/users/annual-report') };
    },
  },

  // ──── 代码分享页 ────
  {
    match: (p) => /^\/shares\/[^/]+$/.test(p),
    pageKey: 'shareView',
    load: async (ctx) => {
      const token = ctx.url.pathname.split('/')[2];
      return { share: await callApi(ctx, `/api/v1/shares/${encodeURIComponent(token)}`) };
    },
  },

  // ──── 提交列表(需登录)──
  {
    match: (p) => p === '/submissions',
    pageKey: 'submissions',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { submissions: await callApi(ctx, '/api/v1/submissions?page=1&pageSize=20') };
    },
  },

  // ──── 提交对比(必须位于 /submissions/:id 之前)──
  {
    match: (p) => /^\/submissions\/compare\/[^/]+\/[^/]+$/.test(p),
    pageKey: 'submissionCompare',
    load: async (ctx) => {
      const [, , , id1, id2] = ctx.url.pathname.split('/');
      if (!ctx.user) return {};
      return { compare: await callApi(ctx, `/api/v1/submissions/compare/${id1}/${id2}`) };
    },
  },

  // ──── 提交详情 ────
  {
    match: (p) => /^\/submissions\/[^/]+$/.test(p),
    pageKey: 'submissionDetail',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      const submission = await callApi(ctx, `/api/v1/submissions/${id}`);
      const data: Record<string, unknown> = { submission };
      if (submission) {
        const [history, logs, testcases] = await Promise.all([
          callApi(ctx, `/api/v1/submissions/${id}/history`),
          callApi(ctx, `/api/v1/submissions/${id}/logs`),
          callApi(ctx, `/api/v1/submissions/${id}/testcases`),
        ]);
        data.history = history;
        data.logs = logs;
        data.testcases = testcases;
      }
      return data;
    },
  },

  // ──── 关注列表(被关注/粉丝)──
  {
    match: (p) => /^\/users\/[^/]+\/(followers|following)$/.test(p),
    pageKey: 'followList',
    load: async (ctx) => {
      const parts = ctx.url.pathname.split('/').filter(Boolean);
      const userId = parts[1];
      const tab = parts[2];
      const data: Record<string, unknown> = {};
      data[tab] = await callApi(ctx, `/api/v1/users/${encodeURIComponent(userId)}/${tab}?page=1&pageSize=20`);
      return data;
    },
  },

  // ──── 创建/编辑比赛(编辑模式预载数据)──
  {
    match: (p) => /^\/match\/[^/]+\/edit$/.test(p),
    pageKey: 'contestEdit',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      if (!ctx.user) return { contest: null, problems: null };
      const contest = await callApi(ctx, `/api/v1/contests/${id}`);
      const problems = contest
        ? await callApi(ctx, `/api/v1/contests/${id}/problems`)
        : null;
      return { contest, problems };
    },
  },

  // ──── 博客编辑(编辑模式预载博客数据)──
  {
    match: (p) => /^\/blog\/[^/]+\/edit$/.test(p),
    pageKey: 'blogEdit',
    load: async (ctx) => {
      const id = ctx.url.pathname.split('/')[2];
      if (!ctx.user) return {};
      return { blog: await callApi(ctx, `/api/v1/blogs/${id}`) };
    },
  },

  // ──── 管理后台:仪表盘 ────
  {
    match: (p) => p === '/admin/dashboard',
    pageKey: 'adminDashboard',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { stats: await callApi(ctx, '/api/v1/admin/stats') };
    },
  },

  // ──── 管理后台:题目管理 ────
  {
    match: (p) => p === '/admin/problems',
    pageKey: 'adminProblems',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { problems: await callApi(ctx, '/api/v1/admin/problems?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:测试数据 ────
  {
    match: (p) => p === '/admin/testcases',
    pageKey: 'adminTestcases',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { problems: await callApi(ctx, '/api/v1/admin/problems?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:标签管理 ────
  {
    match: (p) => p === '/admin/tags',
    pageKey: 'adminTags',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { categories: await callApi(ctx, '/api/v1/tags/categories') };
    },
  },

  // ──── 管理后台:题解审核 ────
  {
    match: (p) => p === '/admin/solution-review',
    pageKey: 'adminSolutionReview',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { solutions: await callApi(ctx, '/api/v1/solutions/admin/review?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:举报处理 ────
  {
    match: (p) => p === '/admin/reports',
    pageKey: 'adminReports',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { reports: await callApi(ctx, '/api/v1/problems/admin/reports?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:用户管理 ────
  {
    match: (p) => p === '/admin/users',
    pageKey: 'adminUsers',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { users: await callApi(ctx, '/api/v1/users/list?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:权限组管理 ────
  {
    match: (p) => p === '/admin/permission-groups',
    pageKey: 'adminPermissionGroups',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { groups: await callApi(ctx, '/api/v1/permission-groups/') };
    },
  },

  // ──── 管理后台:比赛管理 ────
  {
    match: (p) => p === '/admin/contests',
    pageKey: 'adminContests',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { contests: await callApi(ctx, '/api/v1/admin/contests?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:抄袭检测(列表先取比赛)──
  {
    match: (p) => p === '/admin/plagiarism',
    pageKey: 'adminPlagiarism',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { contests: await callApi(ctx, '/api/v1/contests?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:工单管理 ────
  {
    match: (p) => p === '/admin/tickets',
    pageKey: 'adminTickets',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { tickets: await callApi(ctx, '/api/v1/admin/tickets?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:题单管理 ────
  {
    match: (p) => p === '/admin/lists',
    pageKey: 'adminLists',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { lists: await callApi(ctx, '/api/v1/admin/lists?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:训练管理 ────
  {
    match: (p) => p === '/admin/training',
    pageKey: 'adminTraining',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { plans: await callApi(ctx, '/api/v1/training?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:上传管理 ────
  {
    match: (p) => p === '/admin/uploads',
    pageKey: 'adminUploads',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { uploads: await callApi(ctx, '/api/v1/uploads?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:SQL (超级管理员)──
  {
    match: (p) => p === '/admin/sql',
    pageKey: 'adminSql',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { tables: await callApi(ctx, '/api/v1/admin/sql/tables') };
    },
  },

  // ──── 管理后台:公告发送(站点设置)──
  {
    match: (p) => p === '/admin/announcement',
    pageKey: 'adminAnnouncement',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { settings: await callApi(ctx, '/api/v1/settings') };
    },
  },

  // ──── 管理后台:公告列表 ────
  {
    match: (p) => p === '/admin/announcements',
    pageKey: 'adminAnnouncements',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { announcements: await callApi(ctx, '/api/v1/announcements/admin/list?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:友情链接 ────
  {
    match: (p) => p === '/admin/friend-links',
    pageKey: 'adminFriendLinks',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { links: await callApi(ctx, '/api/v1/friend-links/admin') };
    },
  },

  // ──── 管理后台:自定义页面 ────
  {
    match: (p) => p === '/admin/custom-pages',
    pageKey: 'adminCustomPages',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { pages: await callApi(ctx, '/api/v1/pages/admin') };
    },
  },

  // ──── 管理后台:站点设置 ────
  {
    match: (p) => p === '/admin/settings',
    pageKey: 'adminSettings',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { settings: await callApi(ctx, '/api/v1/settings') };
    },
  },

  // ──── 管理后台:AI 模型设置 ────
  {
    match: (p) => p === '/admin/models',
    pageKey: 'adminModels',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { models: await callApi(ctx, '/api/v1/ai/models') };
    },
  },

  // ──── 管理后台:审计日志 ────
  {
    match: (p) => p === '/admin/audit-logs',
    pageKey: 'adminAuditLogs',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { logs: await callApi(ctx, '/api/v1/audit/logs?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:封禁管理 ────
  {
    match: (p) => p === '/admin/bans',
    pageKey: 'adminBans',
    load: async (ctx) => {
      if (!ctx.user) return {};
      const [bannedIPs, bannedDevices] = await Promise.all([
        callApi(ctx, '/api/v1/audit/banned-ips?page=1&pageSize=20'),
        callApi(ctx, '/api/v1/audit/banned-devices?page=1&pageSize=20'),
      ]);
      return { bannedIPs, bannedDevices };
    },
  },

  // ──── 管理后台:博客管理 ────
  {
    match: (p) => p === '/admin/blogs',
    pageKey: 'adminBlogs',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { blogs: await callApi(ctx, '/api/v1/admin/blogs?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:队伍管理 ────
  {
    match: (p) => p === '/admin/teams',
    pageKey: 'adminTeams',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { teams: await callApi(ctx, '/api/v1/admin/teams?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:站内消息 ────
  {
    match: (p) => p === '/admin/messages',
    pageKey: 'adminMessages',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { conversations: await callApi(ctx, '/api/v1/admin/messages/conversations?page=1&pageSize=20') };
    },
  },

  // ──── 管理后台:广告位(站点设置)──
  {
    match: (p) => p === '/admin/ads',
    pageKey: 'adminAds',
    load: async (ctx) => {
      if (!ctx.user) return {};
      return { settings: await callApi(ctx, '/api/v1/settings') };
    },
  },
];

/**
 * 给定 pathname,找出匹配的 loader。返回 null 表示无 SSR 数据(走纯客户端)。
 */
export function findLoader(pathname: string): LoaderEntry | null {
  for (const e of ENTRIES) {
    const matched = typeof e.match === 'string' ? e.match === pathname : e.match(pathname);
    if (matched) return e;
  }
  return null;
}

/** 解析当前请求认证用户(供 SSR 全局数据准备使用) */
export { resolveUserFromRequest };

/**
 * 准备 SSR 全局数据(站点设置、友情链接、自定义页面、当前用户、未读消息、用户主题)。
 * 这些数据原本由 Layout/App 在客户端 useEffect 中拉取,SSR 时直接预取注入。
 */
export async function buildGlobalData(ctx: LoaderCtx) {
  const [settings, friendLinksData, pagesData, unreadData, userSettings] = await Promise.all([
    callApi<Record<string, string>>(ctx, '/api/v1/settings'),
    callApi<{ links?: any[] }>(ctx, '/api/v1/friend-links'),
    callApi<{ pages?: any[] }>(ctx, '/api/v1/pages'),
    ctx.user ? callApi<{ count?: number }>(ctx, '/api/v1/messages/unread-count') : null,
    ctx.user ? callApi<{ settings?: any }>(ctx, '/api/v1/user/settings') : null,
  ]);

  // 解析客户端主题(cookie):SSR 注入让客户端 store 直接读取
  const cookieHeader = ctx.originalRequest.headers.get('Cookie') || '';
  let theme: 'dark' | 'light' | undefined;
  const themeCookie = readCookie(cookieHeader, 'theme');
  if (themeCookie === 'dark' || themeCookie === 'light') theme = themeCookie;

  // 解析客户端语言(cookie)
  let language: 'zh' | 'en' | undefined;
  const langCookie = readCookie(cookieHeader, 'lang');
  if (langCookie === 'zh' || langCookie === 'en') language = langCookie;

  return {
    settings: settings ?? {},
    friendLinks: friendLinksData?.links ?? [],
    pages: pagesData?.pages ?? [],
    user: ctx.user
      ? await (async () => {
          const row: any = await ctx.env.DB.prepare(
            'SELECT id, username, avatar_url, role, permissions, created_at FROM users WHERE id = ?',
          ).bind(ctx.user!.userId).first();
          if (!row) return null;
          // 与 authMiddleware、/auth/me 共用同一份有效权限计算,保证 SSR 首屏
          // 注入的 user.permissions 也包含权限组授予的权限。
          row.permissions = await getEffectivePermissions(ctx.env.DB, ctx.user!.userId, row.permissions);
          return row;
        })()
      : null,
    unreadMessages: unreadData?.count ?? 0,
    userSettings: userSettings?.settings as {
      theme?: 'dark' | 'light';
      custom_css?: string;
      theme_accent?: string;
      theme_radius?: string;
      theme_font?: string;
    } | undefined,
    theme,
    language,
    serverTime: Date.now(),
  };
}

/** 对外暴露的入口:执行 SSR loader 并返回 envelope.page 部分 */
export async function runPageLoader(
  app: Hono<AppType>,
  env: AppType['Bindings'],
  originalRequest: Request,
): Promise<{ envelope: import('./ssr-types').SSRDataEnvelope | null; status: number }> {
  const url = new URL(originalRequest.url);
  const user = await resolveUserFromRequest({ env, originalRequest });
  const ctx: LoaderCtx = { app, env, user, url, originalRequest };
  const entry = findLoader(url.pathname);

  const global = await buildGlobalData(ctx);
  // 关键:按 pageKey 包装 loader 返回值,使 envelope.page 结构为
  //   { [pageKey]: <loader 返回值> }
  // 这样前端 useSSRPage(pageKey) 才能正确取出对应数据。
  // 之前直接把 loader 返回值赋给 page,导致 envelope.page 结构与 pageKey 解耦,
  // 前端 useSSRPage(pageKey) 总是返回 null,SSR 数据从未真正被消费过。
  const page: Record<string, unknown> = {};
  // 详情页 loader 始终返回对象(内部数据可能为 null);关键字段缺失即视为
  // 「资源不存在」,让 SSR 返回 404,避免搜索引擎收录大量 200 的软 404 页面。
  const DETAIL_FIELDS: Record<string, string> = {
    problemDetail: 'problem',
    blogDetail: 'blog',
    solutionDetail: 'solution',
    discussionDetail: 'discussion',
    ticketDetail: 'ticket',
    contestDetail: 'contest',
    customPage: 'page',
  };
  let status = 200;
  if (entry) {
    const loadData = await entry.load(ctx);
    if (loadData) {
      page[entry.pageKey] = loadData;
      const field = DETAIL_FIELDS[entry.pageKey];
      if (field && (loadData as Record<string, unknown>)[field] == null) {
        status = 404;
      }
    }
  }

  return {
    envelope: {
      global,
      path: url.pathname,
      page,
    },
    status,
  };
}
