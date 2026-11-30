import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    // Windows 下编辑器/工具写入的临时文件会锁住句柄，
    // 被 watcher 监听到会以 EBUSY 崩溃，这里直接忽略
    watch: {
      ignored: ['**/.*.tmpdir/**', '**/*.tmp', '**/*.swp', '**/.DS_Store'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:9000',
        changeOrigin: true,
      },
    },
  },
})
