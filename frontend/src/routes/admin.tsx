/* eslint-disable react-refresh/only-export-components -- 路由配置模块只导出 Route 数组,不参与 Fast Refresh */
import { lazy } from 'react';
import { Navigate, Route } from 'react-router-dom';
import { RequireSuperAdmin, RequirePermission } from '../components/RequireSuperAdmin';

// 管理后台(页面文件保持在 pages/admin/)
const AdminLayout = lazy(() => import('../pages/admin/AdminLayout'));
const AdminDashboard = lazy(() => import('../pages/admin/AdminDashboard'));
const AdminCreateProblem = lazy(() => import('../pages/admin/AdminCreateProblem'));
const AdminProblems = lazy(() => import('../pages/admin/AdminProblems'));
const AdminTestcases = lazy(() => import('../pages/admin/AdminTestcases'));
const AdminTags = lazy(() => import('../pages/admin/AdminTags'));
const AdminSolutionReview = lazy(() => import('../pages/admin/AdminSolutionReview'));
const AdminReports = lazy(() => import('../pages/admin/AdminReports'));
const AdminUsers = lazy(() => import('../pages/admin/AdminUsers'));
const AdminPermissionGroups = lazy(() => import('../pages/admin/AdminPermissionGroups'));
const AdminContests = lazy(() => import('../pages/admin/AdminContests'));
const AdminPlagiarism = lazy(() => import('../pages/admin/AdminPlagiarism'));
const AdminTickets = lazy(() => import('../pages/admin/AdminTickets'));
const AdminLists = lazy(() => import('../pages/admin/AdminLists'));
const AdminTraining = lazy(() => import('../pages/admin/AdminTraining'));
const AdminUploads = lazy(() => import('../pages/admin/AdminUploads'));
const AdminSql = lazy(() => import('../pages/admin/AdminSql'));
const AdminAnnouncement = lazy(() => import('../pages/admin/AdminAnnouncement'));
const AdminAnnouncements = lazy(() => import('../pages/admin/AdminAnnouncements'));
const AdminFriendLinks = lazy(() => import('../pages/admin/AdminFriendLinks'));
const AdminCustomPages = lazy(() => import('../pages/admin/AdminCustomPages'));
const AdminSettings = lazy(() => import('../pages/admin/AdminSettings'));
const AdminModels = lazy(() => import('../pages/admin/AdminModels'));
const AdminAuditLogs = lazy(() => import('../pages/admin/AdminAuditLogs'));
const AdminBans = lazy(() => import('../pages/admin/AdminBans'));
const AdminBlogs = lazy(() => import('../pages/admin/AdminBlogs'));
const AdminTeams = lazy(() => import('../pages/admin/AdminTeams'));
const AdminMessages = lazy(() => import('../pages/admin/AdminMessages'));
const AdminAds = lazy(() => import('../pages/admin/AdminAds'));

export const adminRoutes = [
  <Route key="/admin" path="/admin" element={<AdminLayout />}>
    <Route index element={<Navigate to="dashboard" replace />} />
    {/* dashboard 对所有可进入后台的用户开放 */}
    <Route path="dashboard" element={<AdminDashboard />} />
    {/* 题目相关:problem_admin */}
    <Route path="create-problem" element={<RequirePermission requirePermissions={['problem_admin']}><AdminCreateProblem /></RequirePermission>} />
    <Route path="problems" element={<RequirePermission requirePermissions={['problem_admin']}><AdminProblems /></RequirePermission>} />
    <Route path="testcases" element={<RequirePermission requirePermissions={['problem_admin']}><AdminTestcases /></RequirePermission>} />
    <Route path="tags" element={<RequirePermission requirePermissions={['problem_admin']}><AdminTags /></RequirePermission>} />
    <Route path="solution-review" element={<RequirePermission requirePermissions={['problem_admin']}><AdminSolutionReview /></RequirePermission>} />
    <Route path="reports" element={<RequirePermission requirePermissions={['problem_admin']}><AdminReports /></RequirePermission>} />
    {/* 用户管理:仅 admin/super_admin(沿用 hasAllPermissions,与菜单一致) */}
    <Route path="users" element={<RequirePermission><AdminUsers /></RequirePermission>} />
    <Route path="permission-groups" element={<RequirePermission><AdminPermissionGroups /></RequirePermission>} />
    {/* 比赛:contest_admin */}
    <Route path="contests" element={<RequirePermission requirePermissions={['contest_admin']}><AdminContests /></RequirePermission>} />
    <Route path="plagiarism" element={<RequirePermission requirePermissions={['contest_admin']}><AdminPlagiarism /></RequirePermission>} />
    {/* 工单:ticket_admin */}
    <Route path="tickets" element={<RequirePermission requirePermissions={['ticket_admin']}><AdminTickets /></RequirePermission>} />
    {/* 题单/训练:list_admin */}
    <Route path="lists" element={<RequirePermission requirePermissions={['list_admin']}><AdminLists /></RequirePermission>} />
    <Route path="training" element={<RequirePermission requirePermissions={['list_admin']}><AdminTraining /></RequirePermission>} />
    {/* 上传:upload_admin */}
    <Route path="uploads" element={<RequirePermission requirePermissions={['upload_admin']}><AdminUploads /></RequirePermission>} />
    {/* 仅 super admin(id=1 / role='super_admin')访问的高危功能 */}
    <Route path="sql" element={<RequireSuperAdmin><AdminSql /></RequireSuperAdmin>} />
    {/* 仅 admin/super_admin 可见的站点级管理功能(与 AdminLayout permission='super_admin' 一致) */}
    <Route path="announcement" element={<RequirePermission><AdminAnnouncement /></RequirePermission>} />
    <Route path="announcements" element={<RequirePermission><AdminAnnouncements /></RequirePermission>} />
    <Route path="friend-links" element={<RequirePermission><AdminFriendLinks /></RequirePermission>} />
    <Route path="custom-pages" element={<RequirePermission><AdminCustomPages /></RequirePermission>} />
    <Route path="settings" element={<RequirePermission><AdminSettings /></RequirePermission>} />
    <Route path="models" element={<RequirePermission><AdminModels /></RequirePermission>} />
    <Route path="audit-logs" element={<RequirePermission><AdminAuditLogs /></RequirePermission>} />
    <Route path="bans" element={<RequirePermission><AdminBans /></RequirePermission>} />
    <Route path="blogs" element={<RequirePermission><AdminBlogs /></RequirePermission>} />
    <Route path="teams" element={<RequirePermission><AdminTeams /></RequirePermission>} />
    <Route path="messages" element={<RequirePermission><AdminMessages /></RequirePermission>} />
    <Route path="ads" element={<RequirePermission><AdminAds /></RequirePermission>} />
  </Route>,
];
