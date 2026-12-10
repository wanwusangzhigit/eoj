import { BrowserRouter, Routes } from 'react-router-dom';
// StaticRouter 服务端渲染用,从 react-router 直接导出(v7 起 server 入口合并到主包);
// 客户端 bundle 通过 vite externals 处理,体积不会浪费。
import { StaticRouter } from 'react-router';
import { useEffect, Suspense } from 'react';
import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';
import { coreRoutes, communityRoutes, adminRoutes, systemRoutes } from './routes';
import { t } from './i18n';
import { useAuthStore } from './store/auth';
import { useSettingsStore } from './store/settings';
import { useThemeStore, applySystemThemeIfAuto } from './store/theme';
import { api } from './api/client';
import { applyThemeAccent, applyCustomCss, applyUserTheme } from './utils/theme';
import { getSSRGlobal } from './ssr/hydrate';
import './styles/global.css';
import './styles/components.css';
import 'katex/dist/katex.min.css';

function App({ ssrLocation }: { ssrLocation?: string } = {}) {
  // SSR 时代认证态由 httpOnly cookie 承载;初始 user 已通过 SSR 数据注入 store。
  // 这里订阅 user 变化(登录/登出),保持原有副作用语义。
  const user = useAuthStore((s) => s.user);
  const fetchUser = useAuthStore((s) => s.fetchUser);
  const isServer = ssrLocation !== undefined;

  useEffect(() => {
    // 已登录用户首屏若 user 已存在(SSR 注入或刚登录),无需重复请求;
    // 若 user 为空但 cookie 有效(API 端可识别),则触发一次 /me 拉取。
    if (!user) {
      fetchUser();
    }
  }, [user]);

  // 主题定制:加载站点设置并应用管理端配置的主题色
  useEffect(() => {
    const applyTheme = async () => {
      const store = useSettingsStore.getState();
      if (!store.loaded) await store.fetchSettings();
      applyThemeAccent(useSettingsStore.getState().settings.theme_accent);
    };
    applyTheme();
    // 未显式选过主题的新访客:hydration 完成后应用系统深浅偏好(初始渲染读它会 #418)
    applySystemThemeIfAuto();
  }, []);

  // 用户级主题:登录后从 user_settings 恢复用户保存的深浅主题、自定义 CSS 与主题外观
  // (优先级高于管理端 applyThemeAccent —— 用户自定义会覆盖站点级 accent)
  useEffect(() => {
    if (!user) {
      // 退出登录时清理用户级主题覆盖,回到管理端 / 默认
      applyUserTheme({});
      return;
    }
    const applyServerTheme = async () => {
      try {
        // SSR 已经注入 userSettings 时直接用,避免一次额外请求
        const ssrUserSettings = getSSRGlobal()?.userSettings;
        const data = ssrUserSettings
          ? { settings: { theme: ssrUserSettings.theme, custom_css: ssrUserSettings.custom_css, theme_accent: ssrUserSettings.theme_accent, theme_radius: ssrUserSettings.theme_radius, theme_font: ssrUserSettings.theme_font } as Record<string, string> }
          : await api.getUserSettings();
        const t = data.settings?.theme;
        if (t === 'dark' || t === 'light') {
          useThemeStore.getState().applyServerTheme(t);
        }
        // 用户主题外观(accent / radius / font)——覆盖管理端 accent
        applyUserTheme({
          accent: data.settings?.theme_accent,
          radius: data.settings?.theme_radius,
          font: data.settings?.theme_font,
        });
        // 用户自定义主题 CSS
        const css = data.settings?.custom_css;
        if (typeof css === 'string') {
          applyCustomCss(css);
        }
      } catch {
        // ignore
      }
    };
    applyServerTheme();
  }, [user]);

  const routesElement = (
    <ErrorBoundary>
      <Layout>
        <Suspense fallback={<div className="loading-container"><div className="loading-spinner"></div><p>{t('common.loading')}</p></div>}>
          <Routes>
            {coreRoutes}
            {communityRoutes}
            {adminRoutes}
            {systemRoutes}
          </Routes>
        </Suspense>
      </Layout>
    </ErrorBoundary>
  );

  // SSR 与 CSR 共用同一棵路由树,仅外层 Router 不同:服务端用 StaticRouter
  // (基于传入的 location 字符串做匹配),客户端用 BrowserRouter(基于 history API)。
  if (isServer) {
    return (
      <StaticRouter location={ssrLocation!}>
        {routesElement}
      </StaticRouter>
    );
  }
  return (
    <BrowserRouter>
      {routesElement}
    </BrowserRouter>
  );
}

export default App;
