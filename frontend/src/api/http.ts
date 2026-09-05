import axios from 'axios'
import { ElMessage } from 'element-plus'

/** 统一响应体 */
export interface ApiResp<T = any> {
  code: number
  data: T
  message: string
}

const http = axios.create({
  baseURL: '/api',
  timeout: 30000,
})

// 请求拦截：注入 token
http.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

// 响应拦截：解包 code；40101 全局跳登录（L1：带 redirect 回跳）
http.interceptors.response.use(
  (resp) => {
    const body = resp.data as ApiResp
    if (body.code === 0) return body.data
    // 业务错误：抛出供页面 catch 展示
    return Promise.reject(body)
  },
  (err) => {
    if (err.response) {
      const body = err.response.data as ApiResp | undefined
      if (body && body.code === 40101) {
        localStorage.removeItem('token')
        const redirect = encodeURIComponent(
          window.location.pathname + window.location.search
        )
        if (!window.location.pathname.startsWith('/login')) {
          window.location.href = `/login?redirect=${redirect}`
        }
        return Promise.reject(body)
      }
      if (body) return Promise.reject(body)
    }
    ElMessage.error('网络异常，请稍后重试')
    return Promise.reject({ code: -1, message: '网络异常' })
  }
)

/** 快捷取错误文案 */
export function errMsg(e: unknown, fallback = '操作失败'): string {
  if (e && typeof e === 'object' && 'message' in e) {
    return String((e as any).message) || fallback
  }
  return fallback
}

export default http
