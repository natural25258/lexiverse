import { defineStore } from 'pinia'
import { authApi } from '../api'

interface UserState {
  userId: number | null
  nickname: string
  username: string
  difficulty: string
}

/** F1：store 初始化主动请求 /api/auth/me 验证 token */
export const useAuthStore = defineStore('auth', {
  state: (): UserState & { token: string; ready: boolean } => ({
    token: localStorage.getItem('token') || '',
    userId: null,
    nickname: '',
    username: '',
    difficulty: 'CET6',
    ready: false,
  }),
  getters: {
    isLoggedIn: (s) => !!s.token && s.userId !== null,
  },
  actions: {
    async init() {
      if (!this.token) {
        this.ready = true
        return
      }
      try {
        const me: any = await authApi.me()
        this.userId = me.userId
        this.nickname = me.nickname
        this.username = me.username
        this.difficulty = me.difficulty
      } catch {
        // 40101 已由拦截器处理清 token；其他错误保留本地态
      } finally {
        this.ready = true
      }
    },
    async login(username: string, password: string) {
      const data: any = await authApi.login({ username, password })
      this.token = data.token
      this.userId = data.userId
      this.nickname = data.nickname
      this.username = data.username
      this.difficulty = data.difficulty
      localStorage.setItem('token', data.token)
    },
    /** 切换难度档：决定后续生成文章的默认难度 */
    async setDifficulty(difficulty: string) {
      await authApi.updateDifficulty(difficulty)
      this.difficulty = difficulty
    },
    logout() {
      this.token = ''
      this.userId = null
      localStorage.removeItem('token')
    },
  },
})
