import { defineStore } from 'pinia'

/**
 * 阅读页状态机（DD-二 1）：
 * PRACTICE → EXAM_READY → EXAM_RUNNING → EXAM_SUBMIT → REVIEW
 * P1：EXAM_RUNNING 不可切回训练；P2：计时软约束归零不收卷
 */
export type ArticleMode =
  | 'PRACTICE'    // 训练：点词✅ 收词✅ 反馈✅ 可选做题（P3）
  | 'EXAM_READY'  // 时长设定弹窗
  | 'EXAM_RUNNING' // 实战进行中：辅助全锁
  | 'EXAM_SUBMIT' // 交卷判分中
  | 'REVIEW'      // 复盘

export const useArticleStore = defineStore('article', {
  state: () => ({
    mode: 'PRACTICE' as ArticleMode,
    /** 实战计时（秒），归零仅提示（P2 软约束） */
    examRemain: 0,
    examTotal: 0,
    /** 作答草稿（仅选项，不存计时——DD-二 1.3 刷新即弃） */
    drafts: {} as Record<number, string>,
    /** 交卷结果 */
    lastResult: null as {
      attemptId: number
      score: number
      answers: { questionId: number; choice: string | null; correct: boolean }[]
      wrongQuestions: number[]
    } | null,
  }),
  actions: {
    reset() {
      this.mode = 'PRACTICE'
      this.examRemain = 0
      this.examTotal = 0
      this.drafts = {}
      this.lastResult = null
    },
    startExam(minutes: number) {
      this.examTotal = minutes * 60
      this.examRemain = minutes * 60
      this.drafts = {}
      this.mode = 'EXAM_RUNNING'
    },
    tick() {
      if (this.examRemain > 0) this.examRemain -= 1
    },
    setDraft(qid: number, choice: string) {
      this.drafts[qid] = choice
    },
  },
  getters: {
    answeredCount: (s) => Object.keys(s.drafts).length,
    overtime: (s) => s.examRemain === 0 && s.mode === 'EXAM_RUNNING',
  },
})
