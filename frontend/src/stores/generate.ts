import { defineStore } from 'pinia'
import { genApi } from '../api'
import router from '../router'

export interface TaskRow {
  taskId: number
  genType: string
  status: 'PENDING' | 'RUNNING' | 'SUCCESS' | 'FAILED'
  articleId: number | null
  hitRatio: number | null
  createdAt: string
  errorMsg?: string
}

/** F2：刷新恢复——onMounted 拉历史任务，发现进行中任务自动恢复 2s 轮询 */
export const useGenStore = defineStore('generate', {
  state: () => ({
    activeTaskId: null as number | null,
    pollTimer: null as ReturnType<typeof setInterval> | null,
    history: [] as TaskRow[],
    /** 发起响应的降级提示（R-3 toast 用） */
    supplementInfo: null as { supplemented: number; supplementFrom: string } | null,
  }),
  actions: {
    async loadHistory() {
      const data: any = await genApi.tasks(1, 10)
      this.history = data.list
      // 恢复进行中任务的轮询
      const running = this.history.find(
        (t) => t.status === 'PENDING' || t.status === 'RUNNING'
      )
      if (running && this.activeTaskId === null) {
        this.startPolling(running.taskId)
      }
      return data
    },
    startPolling(taskId: number) {
      this.activeTaskId = taskId
      if (this.pollTimer) clearInterval(this.pollTimer)
      this.pollTimer = setInterval(async () => {
        try {
          const s: any = await genApi.status(taskId)
          if (s.status === 'SUCCESS') {
            this.stopPolling()
            this.refreshHistory()
            router.push(`/article/${s.articleId}`)
          } else if (s.status === 'FAILED') {
            this.stopPolling()
            this.refreshHistory()
          }
        } catch {
          this.stopPolling()  // 任务查不到等异常：停止轮询防死循环
        }
      }, 2000)
    },
    stopPolling() {
      if (this.pollTimer) clearInterval(this.pollTimer)
      this.pollTimer = null
      this.activeTaskId = null
    },
    async refreshHistory() {
      try {
        const data: any = await genApi.tasks(1, 10)
        this.history = data.list
      } catch { /* 静默 */ }
    },
  },
})
