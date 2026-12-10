import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', component: () => import('../views/Login.vue'), meta: { public: true } },
    { path: '/register', component: () => import('../views/Register.vue'), meta: { public: true } },
    { path: '/', component: () => import('../views/Dashboard.vue') },
    { path: '/words', component: () => import('../views/Words.vue') },
    { path: '/generate', component: () => import('../views/Generate.vue') },
    { path: '/history', component: () => import('../views/History.vue') },
    { path: '/article/:id', component: () => import('../views/ArticlePage.vue') },
    { path: '/article/:id/quiz', component: () => import('../views/ArticlePage.vue') },
    ...(import.meta.env.DEV
      ? [{ path: '/dev/brush', component: () => import('../views/dev/BrushPreview.vue'), meta: { public: true } }]
      : []),
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
  scrollBehavior() {
    return { top: 0 }
  },
})

// 路由守卫：未登录 → /login（F6 懒加载已由动态 import 保证）
router.beforeEach((to) => {
  const token = localStorage.getItem('token')
  if (!to.meta.public && !token) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }
})

export default router
