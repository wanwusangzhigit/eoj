/* eslint-disable react-refresh/only-export-components -- 路由配置模块只导出 Route 数组,不参与 Fast Refresh */
import { lazy } from 'react';
import { Route } from 'react-router-dom';

// 核心业务:题目、提交、竞赛、榜单、题单、训练、收藏
const ProblemList = lazy(() => import('../pages/core/ProblemList'));
const ProblemDetail = lazy(() => import('../pages/core/ProblemDetail'));
const Submissions = lazy(() => import('../pages/core/Submissions'));
const SubmissionDetail = lazy(() => import('../pages/core/SubmissionDetail'));
const SubmissionCompare = lazy(() => import('../pages/core/SubmissionCompare'));
const Rankings = lazy(() => import('../pages/core/Rankings'));
const Favorites = lazy(() => import('../pages/core/Favorites'));
const WrongProblems = lazy(() => import('../pages/core/WrongProblems'));
const Contests = lazy(() => import('../pages/core/Contests'));
const ContestDetail = lazy(() => import('../pages/core/ContestDetail'));
const CreateContest = lazy(() => import('../pages/core/CreateContest'));
const ProblemLists = lazy(() => import('../pages/core/ProblemLists'));
const ProblemListDetail = lazy(() => import('../pages/core/ProblemListDetail'));
const CreateProblemList = lazy(() => import('../pages/core/CreateProblemList'));
const Training = lazy(() => import('../pages/core/Training'));
const TrainingDetail = lazy(() => import('../pages/core/TrainingDetail'));
const Collections = lazy(() => import('../pages/core/Collections'));

export const coreRoutes = [
  <Route key="/problems" path="/problems" element={<ProblemList />} />,
  <Route key="/problems/:slug" path="/problems/:slug" element={<ProblemDetail />} />,
  <Route key="/submissions" path="/submissions" element={<Submissions />} />,
  <Route key="/submissions/:id" path="/submissions/:id" element={<SubmissionDetail />} />,
  <Route key="/submissions/compare/:id1/:id2" path="/submissions/compare/:id1/:id2" element={<SubmissionCompare />} />,
  <Route key="/rankings" path="/rankings" element={<Rankings />} />,
  <Route key="/favorites" path="/favorites" element={<Favorites />} />,
  <Route key="/matches" path="/matches" element={<Contests />} />,
  <Route key="/match/new" path="/match/new" element={<CreateContest />} />,
  <Route key="/match/:id/edit" path="/match/:id/edit" element={<CreateContest />} />,
  <Route key="/match/:id" path="/match/:id" element={<ContestDetail />} />,
  <Route key="/match/:id/problem/:problemId" path="/match/:id/problem/:problemId" element={<ProblemDetail />} />,
  <Route key="/lists" path="/lists" element={<ProblemLists />} />,
  <Route key="/lists/new" path="/lists/new" element={<CreateProblemList />} />,
  <Route key="/lists/:id" path="/lists/:id" element={<ProblemListDetail />} />,
  <Route key="/training" path="/training" element={<Training />} />,
  <Route key="/training/:id" path="/training/:id" element={<TrainingDetail />} />,
  <Route key="/collections" path="/collections" element={<Collections />} />,
  <Route key="/collections/:id" path="/collections/:id" element={<Collections />} />,
  <Route key="/wrong-problems" path="/wrong-problems" element={<WrongProblems />} />,
];
