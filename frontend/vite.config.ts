import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [
    vue({
      template: {
        compilerOptions: {
          // 认真体插件提供的自定义元素，交给浏览器定义
          isCustomElement: (tag) => tag === 'renzhen-write',
        },
      },
    }),
  ],
  build: {
    // 关键：默认压缩会把 @media (max-width: 992px) 改写成
    // @media (width<=992px)（Media Queries Level 4 范围语法），
    // 老内核（部分安卓 WebView / 旧版浏览器）直接忽略整段规则，
    // 导致所有响应式断点失效。指定较低 target 可强制输出兼容语法。
    cssTarget: 'chrome87',
    target: 'es2018',
  },
  server: {
    port: 5173,
    // Windows 下编辑器/工具写入的临时文件会锁住句柄，
    // 被 watcher 监听到会以 EBUSY 崩溃，这里直接忽略
    watch: {
      ignored: ['**/.*.tmpdir/**', '**/*.tmp', '**/*.swp', '**/.DS_Store'],
    },
    proxy: {
      '/api': {
        // 本地后端默认 9000；要把 dev server 指到线上环境时：
        //   $env:DEV_API_TARGET="http://47.111.175.255"; npm run dev
        target: process.env.DEV_API_TARGET || 'http://127.0.0.1:9000',
        changeOrigin: true,
      },
    },
  },
})
