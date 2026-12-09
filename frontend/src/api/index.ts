import http from './http'

/* 类型工具：拦截器已解包 data，请求函数返回 Promise<data> */
type Data<T = any> = Promise<T>

/* ---------------- Auth ---------------- */
export const authApi = {
  register: (data: { username: string; password: string; nickname?: string; difficulty?: string }): Data =>
    http.post('/auth/register', data),
  login: (data: { username: string; password: string }): Data =>
    http.post('/auth/login', data),
  me: (): Data => http.get('/auth/me'),
  updateDifficulty: (difficulty: string): Data => http.put('/auth/difficulty', { difficulty }),
}

/* ---------------- Word / Dict ---------------- */
export const wordApi = {
  list: (params: { page?: number; size?: number; status?: number | null; keyword?: string }) =>
    http.get('/words', { params }),
  add: (data: { text: string; definition?: string }) => http.post('/words', data),
  importText: (text: string) => http.post('/words/import', { text }),
  importFile: (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return http.post('/words/import-file', fd)
  },
  collect: (data: { text: string; definition?: string; articleId?: number }) =>
    http.post('/words/collect', data),
  due: () => http.get('/words/due'),
  remove: (id: number) => http.delete(`/words/${id}`),
  dict: (word: string) => http.get(`/dict/${word}`),
}

/* ---------------- Syllabus ---------------- */
export const syllabusApi = {
  uploadText: (text: string) =>
    http.post('/syllabus/upload', null, { params: { text } }),
  uploadFile: (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return http.post('/syllabus/upload', fd)
  },
}

/* ---------------- Generate ---------------- */
export interface GenRequest {
  wordIds?: number[]
  explore?: boolean
  difficulty?: string
  count?: number
}
export const genApi = {
  start: (req: GenRequest) => http.post('/generate', req),
  status: (taskId: number) => http.get(`/generate/${taskId}/status`),
  tasks: (page = 1, size = 10) =>
    http.get('/generate/tasks', { params: { page, size } }),
}

/* ---------------- Article ---------------- */
export const articleApi = {
  list: (page = 1, size = 10) => http.get('/articles', { params: { page, size } }),
  recent: (limit = 5) => http.get('/articles/recent', { params: { limit } }),
  detail: (id: number, mode?: 'PRACTICE' | 'EXAM') =>
    http.get(`/articles/${id}`, { params: mode ? { mode } : {} }),
  remove: (id: number) => http.delete(`/articles/${id}`),
}

/* ---------------- Quiz ---------------- */
export const quizApi = {
  submit: (data: {
    articleId: number
    mode: 'EXAM' | 'PRACTICE'
    durationSeconds: number
    answers: { questionId: number; choice: string }[]
  }) => http.post('/quiz/attempt', data),
  attempts: (articleId: number) =>
    http.get('/quiz/attempts', { params: { articleId } }),
}

/* ---------------- Review / Dashboard ---------------- */
export const reviewApi = {
  review: (data: { wordId: number; quality: 5 | 3 | 1; articleId?: number }) =>
    http.post('/review', data),
  batch: (data: { wordTexts: string[]; quality: 5 | 3 | 1; articleId?: number }) =>
    http.post('/review/batch', data),
  stats: (days = 30) => http.get('/review/stats', { params: { days } }),
}
export const dashApi = {
  dashboard: () => http.get('/dashboard'),
}
