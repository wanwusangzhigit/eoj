// 路由按业务域拆分,App.tsx 只负责组装 Router 与全局副作用。
// 数组顺序即匹配优先级:兜底 "*" 在 systemRoutes 末尾。
export { coreRoutes } from './core';
export { communityRoutes } from './community';
export { adminRoutes } from './admin';
export { systemRoutes } from './system';
