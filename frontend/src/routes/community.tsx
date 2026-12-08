/* eslint-disable react-refresh/only-export-components -- 路由配置模块只导出 Route 数组,不参与 Fast Refresh */
import { lazy } from 'react';
import { Route } from 'react-router-dom';

// 社区:用户、博客、讨论、题解、团队、私信、通知、代码分享
const Profile = lazy(() => import('../pages/community/Profile'));
const FollowList = lazy(() => import('../pages/community/FollowList'));
const Blogs = lazy(() => import('../pages/community/Blogs'));
const BlogDetail = lazy(() => import('../pages/community/BlogDetail'));
const BlogEditor = lazy(() => import('../pages/community/BlogEditor'));
const Discussions = lazy(() => import('../pages/community/Discussions'));
const DiscussionDetail = lazy(() => import('../pages/community/DiscussionDetail'));
const GlobalDiscussions = lazy(() => import('../pages/community/GlobalDiscussions'));
const Solutions = lazy(() => import('../pages/community/Solutions'));
const SolutionDetail = lazy(() => import('../pages/community/SolutionDetail'));
const GlobalSolutions = lazy(() => import('../pages/community/GlobalSolutions'));
const Teams = lazy(() => import('../pages/community/Teams'));
const TeamDetail = lazy(() => import('../pages/community/TeamDetail'));
const CreateTeam = lazy(() => import('../pages/community/CreateTeam'));
const Messages = lazy(() => import('../pages/community/Messages'));
const Notifications = lazy(() => import('../pages/community/Notifications'));
const ShareView = lazy(() => import('../pages/community/ShareView'));
// 团队路由下复用题目/比赛详情组件(与 core 同一 chunk)
const ProblemDetail = lazy(() => import('../pages/core/ProblemDetail'));
const ContestDetail = lazy(() => import('../pages/core/ContestDetail'));

export const communityRoutes = [
  <Route key="/profile" path="/profile" element={<Profile />} />,
  <Route key="/users/:id" path="/users/:id" element={<Profile />} />,
  <Route key="/users/:id/followers" path="/users/:id/followers" element={<FollowList />} />,
  <Route key="/users/:id/following" path="/users/:id/following" element={<FollowList />} />,
  <Route key="/solutions/all" path="/solutions/all" element={<GlobalSolutions />} />,
  <Route key="/solutions/:id" path="/solutions/:id" element={<SolutionDetail />} />,
  <Route key="/solutions" path="/solutions" element={<Solutions />} />,
  <Route key="/discussions/all" path="/discussions/all" element={<GlobalDiscussions />} />,
  <Route key="/discussions/:id" path="/discussions/:id" element={<DiscussionDetail />} />,
  <Route key="/discussions" path="/discussions" element={<Discussions />} />,
  <Route key="/notifications" path="/notifications" element={<Notifications />} />,
  <Route key="/messages" path="/messages" element={<Messages />} />,
  <Route key="/messages/:id" path="/messages/:id" element={<Messages />} />,
  <Route key="/teams" path="/teams" element={<Teams />} />,
  <Route key="/teams/new" path="/teams/new" element={<CreateTeam />} />,
  <Route key="/team/:teamId" path="/team/:teamId" element={<TeamDetail />} />,
  <Route key="/team/:teamId/problem/:problemId" path="/team/:teamId/problem/:problemId" element={<ProblemDetail />} />,
  <Route key="/team/:teamId/match/:matchId" path="/team/:teamId/match/:matchId" element={<ContestDetail />} />,
  <Route key="/team/:teamId/match/:matchId/problem/:problemId" path="/team/:teamId/match/:matchId/problem/:problemId" element={<ProblemDetail />} />,
  <Route key="/blogs" path="/blogs" element={<Blogs />} />,
  <Route key="/blogs/:id" path="/blogs/:id" element={<BlogDetail />} />,
  <Route key="/blog/write" path="/blog/write" element={<BlogEditor />} />,
  <Route key="/blog/:id/edit" path="/blog/:id/edit" element={<BlogEditor />} />,
  <Route key="/shares/:token" path="/shares/:token" element={<ShareView />} />,
];
