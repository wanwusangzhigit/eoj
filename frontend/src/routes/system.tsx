/* eslint-disable react-refresh/only-export-components -- 路由配置模块只导出 Route 数组,不参与 Fast Refresh */
import { lazy } from 'react';
import { Route } from 'react-router-dom';

// 系统:首页、认证、工单、设置、搜索、静态页与兜底 404
const Home = lazy(() => import('../pages/system/Home'));
const Login = lazy(() => import('../pages/system/Login'));
const AuthCallback = lazy(() => import('../pages/system/AuthCallback'));
const ForgotPassword = lazy(() => import('../pages/system/ForgotPassword'));
const ResetPassword = lazy(() => import('../pages/system/ResetPassword'));
const UserSettings = lazy(() => import('../pages/system/UserSettings'));
const Tickets = lazy(() => import('../pages/system/Tickets'));
const CreateTicket = lazy(() => import('../pages/system/CreateTicket'));
const TicketDetail = lazy(() => import('../pages/system/TicketDetail'));
const MyFiles = lazy(() => import('../pages/system/MyFiles'));
const AIChat = lazy(() => import('../pages/system/AIChat'));
const Templates = lazy(() => import('../pages/system/Templates'));
const Announcements = lazy(() => import('../pages/system/Announcements'));
const Privacy = lazy(() => import('../pages/system/Privacy'));
const Terms = lazy(() => import('../pages/system/Terms'));
const Contact = lazy(() => import('../pages/system/Contact'));
const SearchPage = lazy(() => import('../pages/system/Search'));
const AnnualReport = lazy(() => import('../pages/system/AnnualReport'));
const CustomPage = lazy(() => import('../pages/system/CustomPage'));
const NotFound = lazy(() => import('../pages/system/NotFound'));

export const systemRoutes = [
  <Route key="/" path="/" element={<Home />} />,
  <Route key="/login" path="/login" element={<Login />} />,
  <Route key="/register" path="/register" element={<Login />} />,
  <Route key="/auth/callback" path="/auth/callback" element={<AuthCallback />} />,
  <Route key="/tickets" path="/tickets" element={<Tickets />} />,
  <Route key="/tickets/new" path="/tickets/new" element={<CreateTicket />} />,
  <Route key="/tickets/:id" path="/tickets/:id" element={<TicketDetail />} />,
  <Route key="/my-files" path="/my-files" element={<MyFiles />} />,
  <Route key="/ai" path="/ai" element={<AIChat />} />,
  <Route key="/privacy" path="/privacy" element={<Privacy />} />,
  <Route key="/terms" path="/terms" element={<Terms />} />,
  <Route key="/contact" path="/contact" element={<Contact />} />,
  <Route key="/forgot-password" path="/forgot-password" element={<ForgotPassword />} />,
  <Route key="/reset-password" path="/reset-password" element={<ResetPassword />} />,
  <Route key="/settings" path="/settings" element={<UserSettings />} />,
  <Route key="/templates" path="/templates" element={<Templates />} />,
  <Route key="/announcements" path="/announcements" element={<Announcements />} />,
  <Route key="/search" path="/search" element={<SearchPage />} />,
  <Route key="/annual-report" path="/annual-report" element={<AnnualReport />} />,
  <Route key="/page/:slug" path="/page/:slug" element={<CustomPage />} />,
  // 兜底路由必须放在最后
  <Route key="*" path="*" element={<NotFound />} />,
];
