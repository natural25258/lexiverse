<template>
  <div class="page article-page">
    <!-- 顶栏：只放返回与实战中的计时/交卷 -->
    <div class="flex-between mb-16">
      <div class="flex gap-12">
        <el-button text @click="$router.back()">← 返回</el-button>
      </div>
      <div v-if="examRunning" class="flex gap-12">
        <span class="timer" :class="{ danger: overtimeWarn }">{{ timerText }}</span>
        <span class="sub-text">已答 {{ store.answeredCount }}/{{ questions.length }}</span>
        <button class="btn-cta" @click="confirmSubmit">交卷</button>
      </div>
    </div>

    <!-- P2：软约束提示条（不弹窗打断） -->
    <div v-if="overtimeWarn" class="overtime-tip">时间已到，可继续完成作答（不会强制收卷）</div>

    <div class="layout">
      <!-- ===== 左栏：导航 + 阅读进度 ===== -->
      <aside class="rail rail-left">
        <div class="rail-title">本篇导航</div>
        <ul class="toc">
          <li v-for="(p, i) in paragraphs" :key="i" :class="{ on: activePara === i }">
            <button @click="jumpTo(i)">
              <span class="num">{{ String(i + 1).padStart(2, '0') }}</span>
              <span class="t">{{ paraLabel(p) }}</span>
            </button>
          </li>
        </ul>

        <div class="ring-wrap">
          <div class="ring">
            <svg width="76" height="76">
              <circle class="bg" cx="38" cy="38" r="32" fill="none" stroke-width="6" />
              <circle class="fg" cx="38" cy="38" r="32" fill="none" stroke-width="6"
                :stroke-dasharray="201"
                :stroke-dashoffset="201 - 201 * progressPct / 100" />
            </svg>
            <div class="pct">{{ progressPct }}%</div>
          </div>
          <div class="ring-cap">已读 {{ readSentences }} / {{ totalSent }} 句</div>
          <div v-if="!readSentences" class="ring-hint">点击单词开始记录</div>
        </div>
      </aside>

      <!-- ===== 中栏：正文 ===== -->
      <GlassCard class="article-card" @scroll="updateActiveByScroll">
        <div class="article-head">
          <div class="meta">
            <span class="pill">{{ article.difficulty }}</span>
            <span class="dim">
              <b>{{ shownWords }}</b> 词 · <b>{{ shownQuestions }}</b> 题 ·
              {{ article.source === 'EXPLORE' ? '探索' : '选词生成' }}
            </span>
          </div>

          <h1 class="article-title">{{ article.title }}</h1>

          <svg class="swash" width="220" height="10" viewBox="0 0 220 10" aria-hidden="true">
            <path d="M2 7 C 46 2, 92 8, 132 4 S 198 3, 218 6" />
          </svg>

          <div class="toolbar">
            <span class="tb-label">{{ modeLabel }}</span>
            <button class="chip" :class="{ on: !examRunning && !reviewMode }"
              :disabled="examRunning" @click="backToPractice">训练</button>
            <button class="chip" :class="{ on: examRunning || reviewMode }"
              :disabled="examRunning" @click="openExam">实战</button>
            <label class="switch" :class="{ disabled: !hasTranslation }"
              :title="hasTranslation ? '显示/隐藏中文对照' : '本篇暂无中文对照'">
              <input type="checkbox" v-model="zhOn" :disabled="!hasTranslation" />
              <span class="track"></span>
              <span class="txt">中文对照</span>
            </label>
          </div>
        </div>

        <div class="passage" ref="passageRef" @click="onPassageClick">
          <div v-for="(p, i) in paragraphs" :key="i" class="para" :data-pi="i">
            <p class="para-en">
              <span v-for="(seg, j) in p" :key="j" :class="{ 'seg-target': seg.target }">
                <template v-if="seg.target">
                  <span v-for="(tk, k) in seg.tokens" :key="k" class="target-word">{{ tk }}</span>
                </template>
                <template v-else>{{ seg.text }}</template>
              </span>
            </p>
            <div v-if="zhOn && translationAt(i)" class="zh">{{ translationAt(i) }}</div>
          </div>
        </div>
      </GlassCard>

      <!-- ===== 右栏：释义 / 答题 ===== -->
      <div class="side">
        <!-- 释义小窗（训练/复盘可用，实战锁定 DD-二 2） -->
        <GlassCard v-if="store.mode === 'PRACTICE' || reviewMode" class="dict-card">
          <div class="dict-body">
            <template v-if="dict">
              <div class="dict-word">{{ dict.word }}</div>
              <div class="dict-en">{{ dict.en || '\u00a0' }}</div>
              <div class="dict-cn">{{ dict.cn || '暂无释义' }}</div>
            </template>
            <div v-else-if="dictLoading" class="dict-placeholder">查询中…</div>
            <div v-else class="dict-placeholder">
              点击文中任意单词查看释义<br />
              查到的词可以直接收进生词本
            </div>
          </div>

          <div class="dict-actions">
            <button v-if="dict && !dict.inWordbook" class="btn-cta dict-btn" @click="collect">加入生词本</button>
            <el-button v-else-if="dict" size="small" disabled plain>已在生词本</el-button>
            <button v-else class="btn-ghost dict-btn" disabled>加入生词本</button>
          </div>
        </GlassCard>

        <!-- 题目区 -->
        <GlassCard class="quiz-card">
          <div class="scroll-area quiz-scroll">
            <!-- 训练：折叠可选做题（P3） -->
            <template v-if="store.mode === 'PRACTICE'">
              <div v-if="!practiceOpen" class="fold clickable" @click="practiceOpen = true">
                检验一下 —— 本篇 {{ questions.length }} 题 ▾
              </div>
              <template v-else>
                <div class="flex-between mb-8">
                  <span class="q-title">随堂练习（不计时）</span>
                  <el-button text size="small" @click="practiceOpen = false">收起</el-button>
                </div>
                <QuestionItem v-for="q in questions" :key="q.id" :q="q" mode="practice"
                  :draft="store.drafts[q.id]" @pick="(c: string) => store.setDraft(q.id, c)" />
              </template>
            </template>

            <!-- 实战作答 -->
            <template v-else-if="store.mode === 'EXAM_RUNNING'">
              <div class="q-title">实战答题</div>
              <QuestionItem v-for="q in questions" :key="q.id" :q="q" mode="exam"
                :draft="store.drafts[q.id]" @pick="(c: string) => store.setDraft(q.id, c)" />
            </template>

            <!-- 交卷中 -->
            <div v-else-if="store.mode === 'EXAM_SUBMIT'" class="dict-skeleton sub-text">判分中…</div>

            <!-- 复盘 -->
            <template v-else-if="reviewMode">
              <div class="score-card">
                <span class="score">{{ reviewScore }}</span>
                <span class="sub-text">分 · 用时 {{ reviewDuration }}</span>
                <InkStamp class="score-stamp" text="已批" :delay="140" />
              </div>
              <QuestionItem v-for="q in questions" :key="q.id" :q="q" mode="review"
                :myChoice="myChoiceOf(q.id)" @locate="locateEvidence" />
              <!-- P4：错题一键复习 -->
              <div v-if="wrongWords.length" class="wrong-bar">
                <div class="sub-text">错题涉及目标词：{{ wrongWords.join(' · ') }}</div>
                <button class="btn-cta mt-8" style="padding: 8px 16px; font-size: 14px"
                  :disabled="batchReviewing" @click="batchReview">
                  {{ batchReviewing ? '提交中…' : '一键发起复习' }}
                </button>
              </div>
            </template>
          </div>
        </GlassCard>
      </div>
    </div>

    <!-- 时长设定弹窗（EXAM_READY） -->
    <el-dialog v-model="examReadyVisible" title="开始实战" width="380px">
      <p class="sub-text">预估时长按词数估算（110 词/分钟 + 做题缓冲），可调整 5~60 分钟</p>
      <div class="flex-between mt-16">
        <span>时长</span>
        <el-input-number v-model="examMinutes" :min="5" :max="60" />
      </div>
      <p class="sub-text mt-16">实战中：点词释义与收词将锁定，计时归零不会强制收卷</p>
      <template #footer>
        <el-button @click="examReadyVisible = false">取消</el-button>
        <button class="btn-cta" @click="startExam">开始</button>
      </template>
    </el-dialog>

    <!-- 实战方式二选一（2026-09-13 体验修订：排除练习效应） -->
    <el-dialog v-model="examChoiceVisible" title="选择实战方式" width="480px"
      :close-on-click-modal="!regenerating" :show-close="!regenerating">
      <div class="choice-list">
        <div class="choice-card clickable" @click="chooseSameArticle">
          <div class="choice-title">本篇实战</div>
          <div class="sub-text">刚读过的这篇直接计时作答，不消耗额度</div>
        </div>
        <div class="choice-card clickable" :class="{ disabled: regenerating }" @click="chooseNewArticle">
          <div class="choice-title">换新文章实战 <span class="quota-tip">消耗 1 次额度</span></div>
          <div class="sub-text">同一批目标词生成全新文章与题目，排除记忆干扰，检验真实掌握度</div>
        </div>
      </div>
      <div v-if="regenerating" class="regen-status">
        <span class="regen-pulse"></span>
        <div>
          <div>新文章生成中…（约 30~60 秒）</div>
          <div class="sub-text">完成后自动进入新文章实战，可先关闭本窗口</div>
        </div>
      </div>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import GlassCard from '../components/GlassCard.vue'
import QuestionItem from '../components/QuestionItem.vue'
import InkStamp from '../components/InkStamp.vue'
import { articleApi, genApi, quizApi, wordApi, reviewApi } from '../api'
import { errMsg } from '../api/http'
import { useArticleStore } from '../stores/article'

const route = useRoute()
const router = useRouter()
const store = useArticleStore()

const article = ref<any>({})
const words = ref<any[]>([])
const questions = ref<any[]>([])
const lastAttempt = ref<any>(null)
const passageRef = ref<HTMLElement>()

/* 统计数字滚动 */
const shownWords = ref(0)
const shownQuestions = ref(0)

function animateCount(target: number, out: { value: number }) {
  const from = out.value
  const t0 = performance.now()
  const dur = 700
  const tick = (t: number) => {
    const k = Math.min(1, (t - t0) / dur)
    const eased = 1 - Math.pow(1 - k, 3)
    out.value = Math.round(from + (target - from) * eased)
    if (k < 1) requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
}

const practiceOpen = ref(false)
const showPassage = ref(false)
const dict = ref<any>(null)
const dictLoading = ref(false)
const examMinutes = ref(5)
const batchReviewing = ref(false)
const examChoiceVisible = ref(false)
const regenerating = ref(false)
let regenTimer: ReturnType<typeof setInterval> | null = null

let dictTimer: ReturnType<typeof setTimeout> | null = null
let tickTimer: ReturnType<typeof setInterval> | null = null

/** [[word]] 标记解析为 segments */
type Seg = { target: boolean; text?: string; tokens?: string[] }

function parseSegments(text: string): Seg[] {
  const out: Seg[] = []
  const re = /\[\[([^\]]+)\]\]/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ target: false, text: text.slice(last, m.index) })
    out.push({ target: true, tokens: m[1].split(/(\s+)/) })
    last = m.index + m[0].length
  }
  if (last < text.length) out.push({ target: false, text: text.slice(last) })
  return out
}

/** 按空行切段，每段单独解析 */
const paragraphs = computed<Seg[][]>(() => {
  const content: string = article.value.content || ''
  if (!content.trim()) return []
  return content.split(/\n{2,}/).map(parseSegments)
})

/* ---------- 阅读进度：点击触发，按句子推进 ---------- */
const paraTexts = computed<string[]>(() =>
  (article.value.content || '').split(/\n{2,}/).map((t: string) => t.replace(/\[\[|\]\]/g, ''))
)

/** 句子边界（字符偏移） */
function sentenceBounds(text: string): number[] {
  const out: number[] = []
  let acc = 0
  text.replace(/[^.!?]+[.!?]*\s*/g, (m) => {
    acc += m.length
    out.push(acc)
    return m
  })
  if (!out.length) out.push(text.length)
  return out
}

const sentCounts = computed<number[]>(() => paraTexts.value.map((t: string) => sentenceBounds(t).length))
const totalSent = computed(() => sentCounts.value.reduce((a: number, b: number) => a + b, 0))

/** 每段第一句在全文中的序号偏移 */
const sentPrefix = computed<number[]>(() => {
  const out: number[] = []
  let run = 0
  sentCounts.value.forEach((c: number) => {
    out.push(run)
    run += c
  })
  return out
})

const activePara = ref(0)
const readSentences = ref(0)
const progressPct = computed(() =>
  totalSent.value ? Math.round((readSentences.value / totalSent.value) * 100) : 0
)

/** 中文对照（后端下发 translations 后自动可用） */
const hasTranslation = computed(
  () => Array.isArray(article.value.translations) && article.value.translations.length > 0
)
const zhOn = ref(false)

function translationAt(i: number): string {
  const t = article.value.translations
  return Array.isArray(t) && t[i] ? String(t[i]) : ''
}

function paraLabel(p: Seg[]): string {
  const text = p
    .map((s) => (s.target ? (s.tokens || []).join('') : s.text || ''))
    .join('')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > 24 ? text.slice(0, 24) + '…' : text
}

function jumpTo(i: number) {
  const el = document.querySelector(`.para[data-pi="${i}"]`) as HTMLElement | null
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    activePara.value = i
  }
}

/** 光标位置（取词与进度共用） */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const doc = document as any
  if (typeof doc.caretRangeFromPoint === 'function') {
    const r = doc.caretRangeFromPoint(x, y)
    if (r) return { node: r.startContainer, offset: r.startOffset }
  } else if (typeof doc.caretPositionFromPoint === 'function') {
    const p = doc.caretPositionFromPoint(x, y)
    if (p) return { node: p.offsetNode, offset: p.offset }
  }
  return null
}

/** 点击：查词 + 记录所在句子 */
function onPassageClick(ev: MouseEvent) {
  onWordClick(ev)

  const pos = caretAt(ev.clientX, ev.clientY)
  if (!pos) return
  const el = pos.node.nodeType === Node.TEXT_NODE
    ? (pos.node.parentElement as HTMLElement | null)
    : (pos.node as HTMLElement | null)
  const paraEl = el?.closest('.para') as HTMLElement | null
  if (!paraEl) return

  const pi = Number(paraEl.dataset.pi)
  if (Number.isNaN(pi)) return
  activePara.value = pi

  const p = paraEl.querySelector('p')
  if (!p) return
  const r = document.createRange()
  r.setStart(p, 0)
  try {
    r.setEnd(pos.node, pos.offset)
  } catch {
    return
  }
  const off = r.toString().length
  const bounds = sentenceBounds(paraTexts.value[pi] || '')
  let si = bounds.findIndex((b) => off < b)
  if (si < 0) si = bounds.length - 1

  const g = (sentPrefix.value[pi] || 0) + si + 1
  if (g > readSentences.value) readSentences.value = g
}

/** 文章列滚动时同步左栏高亮（页面本身不滚动） */
function updateActiveByScroll() {
  const sc = document.querySelector('.article-card') as HTMLElement | null
  if (!sc) return
  const els = Array.from(sc.querySelectorAll('.para')) as HTMLElement[]
  if (!els.length) return

  // 文章列滚到底 → 高亮最后一段
  if (sc.scrollTop + sc.clientHeight >= sc.scrollHeight - 10) {
    activePara.value = els.length - 1
    return
  }

  const line = sc.scrollTop + sc.clientHeight * 0.35
  let idx = 0
  els.forEach((el, i) => {
    if (el.offsetTop <= line) idx = i
  })
  activePara.value = idx
}

/* ---------- 段落进场动效：每次进入视口都重放 ---------- */
let paraIO: IntersectionObserver | null = null

function observeParas() {
  const card = document.querySelector('.article-card') as HTMLElement | null
  const passage = card?.querySelector('.passage') as HTMLElement | null
  if (!card || !passage) return

  passage.classList.add('reveal')
  if (paraIO) paraIO.disconnect()

  paraIO = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        // 进入 → 模糊淡入；离开 → 复位，下次再进来重新播放
        if (e.isIntersecting) e.target.classList.add('in')
        else e.target.classList.remove('in')
      })
    },
    { root: card, threshold: 0.06, rootMargin: '0px 0px -6% 0px' }
  )
  passage.querySelectorAll('.para').forEach((el) => paraIO!.observe(el))
}

const reviewMode = computed(() => store.mode === 'REVIEW')
const examRunning = computed(
  () => store.mode === 'EXAM_RUNNING' || store.mode === 'EXAM_SUBMIT'
)

/** 工具条左侧的当前模式文案（与右侧胶囊状态保持一致） */
const modeLabel = computed(() => {
  switch (store.mode) {
    case 'EXAM_READY': return '实战准备'
    case 'EXAM_RUNNING': return '实战中'
    case 'EXAM_SUBMIT': return '判分中'
    case 'REVIEW': return '复盘模式'
    default: return '训练模式'
  }
})
const overtimeWarn = computed(() => store.overtime)
const reviewScore = computed(() => store.lastResult?.score ?? lastAttempt.value?.score ?? 0)
const reviewDuration = computed(() => {
  const s = reviewDurationSec.value
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const reviewDurationSec = ref(0)

const timerText = computed(() => {
  const s = store.examRemain
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
})

/** 复盘：错题目标词归集（DD-二 5.2：related_words ∩ 答错；无标注取 evidence 中目标词） */
const wrongWords = computed(() => {
  if (!store.lastResult) return []
  const wrongSet = new Set(store.lastResult.wrongQuestions)
  const targetTexts = new Set(words.value.map((w: any) => w.text))
  const out = new Set<string>()
  for (const q of questions.value) {
    if (!wrongSet.has(q.id)) continue
    for (let rw of q.relatedWords || []) {
      rw = rw.toLowerCase()
      if (targetTexts.has(rw)) out.add(rw)
    }
    if (!(q.relatedWords || []).length && q.evidence) {
      // evidence 句中出现的目标词兜底
      for (const w of words.value) {
        if (w.hit && q.evidence.toLowerCase().includes(w.text)) out.add(w.text)
      }
    }
  }
  return [...out]
})

const examReadyVisible = computed({
  get: () => store.mode === 'EXAM_READY',
  set: (v) => { if (!v && store.mode === 'EXAM_READY') store.mode = 'PRACTICE' },
})

async function loadArticle(id: number) {
  store.reset()
  readSentences.value = 0
  activePara.value = 0
  zhOn.value = false
  try {
    // mode=PRACTICE：后端返回答案（训练即时判分 P3 + 复盘恢复共用）
    const data: any = await articleApi.detail(id, 'PRACTICE')
    // 后端把 translations 放在响应顶层，这里合并进 article，供模板统一读取
    article.value = { ...data.article, translations: data.translations || [] }
    words.value = data.words
    questions.value = data.questions
    lastAttempt.value = data.lastAttempt

    // 数字从 0 滚上去
    shownWords.value = 0
    shownQuestions.value = 0
    animateCount(data.article?.wordCount || 0, shownWords)
    animateCount((data.questions || []).length, shownQuestions)
    // DD-二 1.3：有交卷记录 → 直接进复盘（REVIEW 恢复）
    if (lastAttempt.value) {
      store.mode = 'REVIEW'
      const attempts: any = await quizApi.attempts(id).catch(() => [])
      const a = attempts[0]
      if (a) {
        reviewDurationSec.value = a.durationSeconds
        store.lastResult = {
          attemptId: a.attemptId,
          score: Number(a.score),
          answers: a.answers,
          wrongQuestions: a.answers.filter((x: any) => !x.correct).map((x: any) => x.questionId),
        }
      }
    }
    // 时长预估：ceil(词数/110) + 2 分钟缓冲
    examMinutes.value = Math.min(60, Math.max(5, Math.ceil((data.article.wordCount || 300) / 110) + 2))
    // 换新文章实战跳转：直接进入时长设定
    if (route.query.exam === '1' && !lastAttempt.value) {
      store.mode = 'EXAM_READY'
      router.replace({ query: {} })
    }

    // 渲染完成后初始化动效与进度
    await nextTick()
    observeParas()
    updateActiveByScroll()
  } catch (e) {
    ElMessage.error(errMsg(e))
    router.back()
  }
}

onMounted(() => {
  loadArticle(Number(route.params.id))
})

/** 同路由文章互跳（换新文章实战）：组件复用不重新挂载，watch 参数重新加载 */
watch(() => route.params.id, (nid) => {
  if (!nid || !route.path.startsWith('/article/')) return
  if (tickTimer) { clearInterval(tickTimer); tickTimer = null }
  dict.value = null
  practiceOpen.value = false
  showPassage.value = false
  loadArticle(Number(nid))
})

onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer)
  if (paraIO) { paraIO.disconnect(); paraIO = null }
  stopRegenPolling()
  // 离开阅读页清理实战状态（顶栏全局词典锁定依赖该状态）
  if (store.mode === 'EXAM_RUNNING' || store.mode === 'EXAM_SUBMIT') store.reset()
})

/* ---------- 实战方式二选一（2026-09-13 修订：练习效应） ---------- */
function openExam() {
  if (examRunning.value) return
  examChoiceVisible.value = true
}

function chooseSameArticle() {
  examChoiceVisible.value = false
  store.mode = 'EXAM_READY'
}

async function chooseNewArticle() {
  if (regenerating.value) return
  regenerating.value = true
  try {
    // 1. 目标词全部入库（生成 API 只认生词本 wordId；已在库的直接复用）
    const ids: number[] = []
    for (const w of words.value) {
      if (w.wordId) { ids.push(w.wordId); continue }
      const r: any = await wordApi.collect({ text: w.text, articleId: article.value.id })
      ids.push(r.id)
      w.wordId = r.id
    }
    if (ids.length < 3) throw new Error('目标词不足 3 个，无法生成')
    // 2. 发起生成（同批目标词，上限 20）
    const resp: any = await genApi.start({ wordIds: ids.slice(0, 20) })
    // 3. 本地轮询：成功后跳新文章并直接进入实战
    pollRegen(resp.taskId)
  } catch (e) {
    regenerating.value = false
    ElMessage.error(errMsg(e))
  }
}

function pollRegen(taskId: number) {
  stopRegenPolling()
  regenTimer = setInterval(async () => {
    try {
      const s: any = await genApi.status(taskId)
      if (s.status === 'SUCCESS') {
        stopRegenPolling()
        regenerating.value = false
        examChoiceVisible.value = false
        router.push(`/article/${s.articleId}?exam=1`)
      } else if (s.status === 'FAILED') {
        stopRegenPolling()
        regenerating.value = false
        ElMessage.error(s.errorMsg || '生成失败，额度已退回')
      }
    } catch {
      stopRegenPolling()
      regenerating.value = false
      ElMessage.error('任务状态查询失败，请到生成中心查看')
    }
  }, 2000)
}

function stopRegenPolling() {
  if (regenTimer) { clearInterval(regenTimer); regenTimer = null }
}

watch(() => store.mode, (m) => {
  if (m === 'EXAM_RUNNING') {
    tickTimer = setInterval(() => store.tick(), 1000)
  } else if (tickTimer) {
    clearInterval(tickTimer)
    tickTimer = null
  }
})

/* ---------- 点词（训练/复盘可用，实战锁死） ---------- */
function onWordClick(ev: MouseEvent) {
  if (store.mode !== 'PRACTICE' && !reviewMode.value) return
  const el = ev.target as HTMLElement
  let word = ''
  if (el.classList?.contains('target-word')) {
    // 目标词高亮 span：本身就是单词，直接取文本
    word = (el.textContent || '').trim().replace(/[^A-Za-z'-]/g, '')
  } else {
    // 普通文本段：按点击位置取词（划词软件标准做法）
    word = wordAtPoint(ev.clientX, ev.clientY)
  }
  // 首尾连接符修剪 + 长度上限（超长串不发请求）
  word = word.replace(/^['-]+|['-]+$/g, '')
  if (!word || word.length < 2 || word.length > 30) return
  if (dictTimer) clearTimeout(dictTimer)
  // F3：300ms 防抖
  dictTimer = setTimeout(() => lookup(word.toLowerCase()), 300)
}

/** 按坐标取词：caretRangeFromPoint 拿到文本节点内偏移，向两侧扩展到单词边界 */
function wordAtPoint(x: number, y: number): string {
  const doc = document as any
  let node: Node | null = null
  let offset = 0
  if (typeof doc.caretRangeFromPoint === 'function') {
    const r = doc.caretRangeFromPoint(x, y)
    if (r) { node = r.startContainer; offset = r.startOffset }
  } else if (typeof doc.caretPositionFromPoint === 'function') {
    const p = doc.caretPositionFromPoint(x, y)
    if (p) { node = p.offsetNode; offset = p.offset }
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return ''
  const text = node.textContent || ''
  const isW = (c: string) => /[A-Za-z'-]/.test(c)
  let start = offset
  let end = offset
  if ((offset > 0 && isW(text[offset - 1])) || isW(text[offset])) {
    // 光标落在词内：向两侧扩展到边界
    while (start > 0 && isW(text[start - 1])) start--
    while (end < text.length && isW(text[end])) end++
  } else {
    // 落在空白/标点上：先向右找最近词，找不到再向左
    let i = offset
    while (i < text.length && !isW(text[i])) i++
    const s2 = i
    while (i < text.length && isW(text[i])) i++
    if (s2 < i) { start = s2; end = i } else {
      let j = offset
      while (j > 0 && !isW(text[j - 1])) j--
      const e2 = j
      while (j > 0 && isW(text[j - 1])) j--
      if (j >= e2) return ''
      start = j; end = e2
    }
  }
  return text.slice(start, end).replace(/^['-]+|['-]+$/g, '')
}

let lastLookupKey = ''
async function lookup(word: string) {
  if (word === lastLookupKey && dict.value) return  // F3：请求中禁发新请求的简化版
  lastLookupKey = word
  dictLoading.value = true
  try {
    dict.value = await wordApi.dict(word)
  } catch (e) {
    dict.value = { word, en: '', cn: '', inWordbook: false }
  } finally {
    dictLoading.value = false
  }
}

async function collect() {
  if (!dict.value) return
  try {
    const r: any = await wordApi.collect({
      text: dict.value.word,
      definition: dict.value.cn || undefined,
      articleId: article.value.id,
    })
    dict.value.inWordbook = true
    if (!r.duplicated) ElMessage.success('已加入生词本')
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

/* ---------- 实战 ---------- */
async function startExam() {
  // 加固：拉无答案版题目覆盖内存，实战期间网络层与内存均无答案
  try {
    const data: any = await articleApi.detail(article.value.id, 'EXAM')
    questions.value = data.questions
  } catch { /* 拉取失败不阻塞实战 */ }
  store.startExam(examMinutes.value)
}

async function confirmSubmit() {
  if (store.answeredCount === 0) {
    ElMessage.warning('至少作答 1 题才能交卷')
    return
  }
  const unanswered = questions.value.length - store.answeredCount
  try {
    await ElMessageBox.confirm(
      `已答 ${store.answeredCount} 题${unanswered ? `，${unanswered} 题未作答` : ''}，确认交卷？`,
      '交卷确认',
      { confirmButtonText: '交卷', cancelButtonText: '继续作答' }
    )
  } catch { return }
  await submit()
}

async function submit() {
  store.mode = 'EXAM_SUBMIT'
  try {
    const answers = questions.value
      .filter((q) => store.drafts[q.id])
      .map((q) => ({ questionId: q.id, choice: store.drafts[q.id] }))
    const r: any = await quizApi.submit({
      articleId: article.value.id,
      mode: 'EXAM',
      durationSeconds: store.examTotal - store.examRemain,
      answers,
    })
    store.lastResult = r
    reviewDurationSec.value = store.examTotal - store.examRemain
    store.mode = 'REVIEW'
    // 交卷后重新拉题：此刻后端返回答案/定位句/解析，复盘完整展示
    articleApi.detail(article.value.id, 'PRACTICE')
      .then((d: any) => { questions.value = d.questions })
      .catch(() => {})
  } catch (e) {
    ElMessage.error(errMsg(e))
    store.mode = 'EXAM_RUNNING'  // 判分失败回到作答，草稿还在
  }
}

async function backToPractice() {
  // 实战期间题目被无答案版覆盖，切回训练需恢复答案（即时判分）
  if (!questions.value[0]?.answer) {
    try {
      const d: any = await articleApi.detail(article.value.id, 'PRACTICE')
      questions.value = d.questions
    } catch { /* 忽略：保持现状 */ }
  }
  store.mode = 'PRACTICE'
  showPassage.value = true
}

function myChoiceOf(qid: number): string | null {
  if (store.lastResult) {
    return store.lastResult.answers.find((a) => a.questionId === qid)?.choice ?? null
  }
  return null
}

/* ---------- 复盘定位句：滚动到原文并高亮 ---------- */
function locateEvidence(evidence: string) {
  showPassage.value = true
  requestAnimationFrame(() => {
    const passage = passageRef.value
    if (!passage) return
    const text = passage.textContent || ''
    const idx = text.indexOf(evidence.slice(0, 40))
    if (idx >= 0) {
      // 简化定位：遍历子节点找到包含句子的元素滚动过去
      const walker = document.createTreeWalker(passage, NodeFilter.SHOW_TEXT)
      let node: Node | null
      while ((node = walker.nextNode())) {
        if (node.textContent && evidence.slice(0, 40).includes(node.textContent.trim().slice(0, 20))) {
          const parent = (node as Text).parentElement
          parent?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          parent?.animate(
            [{ background: 'rgba(34,211,238,0.3)' }, { background: 'transparent' }],
            { duration: 1800 }
          )
          return
        }
      }
    }
  })
}

/* ---------- P4 错题一键复习 ---------- */
async function batchReview() {
  batchReviewing.value = true
  try {
    const r: any = await reviewApi.batch({
      wordTexts: wrongWords.value,
      quality: 1,
      articleId: article.value.id,
    })
    ElMessage.success(`${r.scheduled} 个词已加入明日复习计划${r.collected ? `（新收录 ${r.collected}）` : ''}`)
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    batchReviewing.value = false
  }
}
</script>

<style scoped>
.article-page { max-width: 1360px; }

/* ---------- 应用式全高布局：只中间滚动 ---------- */
/* ---------- 应用式全高布局：整页固定，只中间滚动 ---------- */
.article-page {
  position: fixed;
  top: 64px;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 16px 26px 20px;
}

.layout {
  flex: 1;
  min-height: 0;
  width: 100%;
  max-width: 1390px;
  margin: 0 auto;
  display: grid;
  grid-template-columns: 200px minmax(0, 1fr) 340px;
  gap: 48px;
  align-items: stretch;
}

/* 左栏固定，不随文章滚动 */
.rail { position: static; }
.rail-left { overflow-y: auto; }

/* 右栏固定：查词卡定高，题目卡占余下并独立滚动 */
.side {
  display: flex;
  flex-direction: column;
  gap: 18px;
  min-height: 0;
  overflow: hidden;
}

/* ---------- 左栏 ---------- */
.rail { position: sticky; top: 92px; }
.rail-title {
  font-size: 12px; color: var(--ink-3); letter-spacing: .08em;
  margin-bottom: 12px; padding-left: 2px;
}
.toc { list-style: none; margin: 0; padding: 0; }
.toc li { margin-bottom: 2px; }
.toc button {
  width: 100%; display: flex; gap: 9px; align-items: baseline;
  text-align: left; border: none; background: transparent; cursor: pointer;
  font-family: inherit; font-size: 13px; color: var(--ink-3);
  padding: 8px 11px; border-radius: 10px; line-height: 1.45;
  transition: background .2s var(--ease), color .2s var(--ease);
}
.toc button:hover { background: rgba(255, 255, 255, .75); color: var(--ink-2); }
.toc li.on button {
  background: #fff; color: var(--ink); font-weight: 600;
  box-shadow: var(--shadow-1);
}
.toc .num { font-size: 11px; color: var(--ink-3); font-variant-numeric: tabular-nums; }
.toc li.on .num { color: var(--brand); }
.toc .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.ring-wrap {
  margin-top: 24px; padding: 18px 14px 14px;
  background: rgba(255, 255, 255, .6);
  border-radius: var(--radius-card);
  text-align: center;
}
.ring { position: relative; width: 76px; height: 76px; margin: 0 auto 10px; }
.ring svg { transform: rotate(-90deg); }
.ring .bg { stroke: var(--line-soft); }
.ring .fg {
  stroke: var(--brand-2); stroke-linecap: round;
  transition: stroke-dashoffset .35s var(--ease);
}
.ring .pct {
  position: absolute; inset: 0; display: grid; place-items: center;
  font-size: 17px; font-weight: 700; color: var(--brand);
  font-variant-numeric: tabular-nums;
}
.ring-cap { font-size: 12px; color: var(--ink-3); }
.ring-hint { font-size: 11px; color: var(--ink-3); margin-top: 5px; opacity: .8; }

/* ---------- 中栏 ---------- */
.article-card {
  padding: 34px 38px 30px;
  position: relative;
  overflow-y: auto;
  min-height: 0;
  scrollbar-width: thin;
  scrollbar-color: #DCD6CA transparent;
}
.article-card::-webkit-scrollbar { width: 5px; }
.article-card::-webkit-scrollbar-thumb { background: #DCD6CA; border-radius: 4px; }
.article-title {
  color: var(--ink);
  font-size: 27px;
  line-height: 1.38;
  margin: 14px 0 6px;
  letter-spacing: -.012em;
}

/* meta：pill + 灰字，位于标题上方 */
.article-head .meta { display: flex; align-items: center; gap: 10px; }
.pill {
  font-size: 12px;
  padding: 4px 11px;
  border-radius: 999px;
  background: var(--brand-soft);
  color: var(--brand);
  font-weight: 600;
  line-height: 1.4;
}
.meta .dim { font-size: 12px; color: var(--ink-3); }
.meta .dim b {
  font-weight: 600;
  color: var(--ink-2);
  font-variant-numeric: tabular-nums;
}

/* 手绘下划线 */
.swash { display: block; margin: -2px 0 22px; }
.swash path {
  stroke: var(--warm);
  stroke-width: 3;
  fill: none;
  stroke-linecap: round;
  stroke-dasharray: 320;
  stroke-dashoffset: 320;
  animation: swash-draw 1s var(--ease) .3s forwards;
}
@keyframes swash-draw { to { stroke-dashoffset: 0; } }

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  margin-bottom: 26px;
  background: var(--surface-soft);
  border: 1px solid #F2EDE3;
  border-radius: 18px;
}
.tb-label {
  font-size: 13px;
  color: var(--ink-2);
  margin-right: auto;
  padding-left: 4px;
}

.chip {
  font-size: 13px;
  padding: 7px 16px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: var(--ink-2);
  cursor: pointer;
  font-family: inherit;
  transition: background .2s var(--ease), color .2s var(--ease), box-shadow .2s var(--ease);
}
.chip:hover { background: #fff; box-shadow: var(--shadow-1); }
.chip.on {
  background: var(--brand);
  color: #fff;
  font-weight: 600;
  box-shadow: 0 4px 12px rgba(31, 111, 92, .2);
}
.chip:disabled { opacity: .5; cursor: not-allowed; }

.switch { display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none; }
.switch input { display: none; }
.switch .track {
  width: 40px; height: 23px; border-radius: 999px; background: #DED8CC;
  position: relative; transition: background .24s var(--ease);
}
.switch .track::after {
  content: ""; position: absolute; top: 3px; left: 3px;
  width: 17px; height: 17px; border-radius: 50%; background: #fff;
  box-shadow: 0 1px 3px rgba(0, 0, 0, .18);
  transition: transform .24s var(--spring);
}
.switch input:checked + .track { background: var(--brand); }
.switch input:checked + .track::after { transform: translateX(17px); }
.switch .txt { font-size: 13px; color: var(--ink-2); }
.switch.disabled { opacity: .45; cursor: not-allowed; }

.passage {
  color: var(--text-article); font-size: 17px; line-height: 1.95;
  margin-top: 4px;
}
.para { position: relative; padding-left: 18px; margin-bottom: 26px; }
.para:last-child { margin-bottom: 0; }
.para-en { margin: 0; }

/* 阅读轨迹点 */
.para::before {
  content: "";
  position: absolute;
  left: 0;
  top: 11px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--line);
  transition: background .4s var(--ease), transform .4s var(--spring), box-shadow .4s var(--ease);
}
.para.in::before { background: var(--brand-2); transform: scale(1.15); }
.para.in:hover::before { box-shadow: 0 0 0 4px rgba(46, 139, 114, .14); }

/* 段落进入：模糊上浮（由 IntersectionObserver 加 .in） */
.passage.reveal .para {
  opacity: 0;
  transform: translateY(14px);
  filter: blur(5px);
}
.passage.reveal .para.in {
  opacity: 1;
  transform: none;
  filter: none;
}
.para {
  transition: opacity .6s var(--ease), transform .6s var(--ease), filter .6s var(--ease);
}

/* 卡片进场 */
.article-card { animation: card-in .5s var(--ease) both; }
@keyframes card-in {
  from { opacity: 0; transform: translateY(12px) scale(.99); }
  to   { opacity: 1; transform: none; }
}

/* 目标词：悬停时下划线扫过 + 轻微上浮 */
.target-word {
  transition: background .2s var(--ease), transform .2s var(--ease), box-shadow .2s var(--ease);
}
.target-word:hover {
  background: #D8EAE1;
  transform: translateY(-1px);
  box-shadow: 0 1px 0 var(--brand-2);
}
.seg-target .target-word { margin: 0 1px; }

/* 中文对照：可读但不抢主体 */
.zh {
  margin-top: 10px; padding-left: 13px;
  border-left: 2px solid #E6DCCB;
  font-size: 14px; line-height: 1.9; color: var(--ink-3);
  animation: zh-in .3s var(--ease) both;
}
@keyframes zh-in {
  from { opacity: 0; transform: translateY(3px); }
  to   { opacity: 1; transform: none; }
}
.timer { font-size: 20px; font-weight: 700; color: var(--text-primary); font-variant-numeric: tabular-nums; }
.timer.danger { color: var(--red-wrong); }
.overtime-tip {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.35);
  color: var(--amber-warn); border-radius: 10px; padding: 8px 14px; font-size: 13px; margin-bottom: 12px;
}
/* 释义卡固定在上方，不参与滚动 */
/* 释义卡固定尺寸：空态/查询中/结果 都不改变高度 */
.dict-card {
  flex: none;
  display: flex;
  flex-direction: column;
  min-height: 244px;
  max-height: 372px;
  padding: 20px 20px 16px;
}
.dict-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 2px;
  scrollbar-width: thin;
  scrollbar-color: #DCD6CA transparent;
}
.dict-body::-webkit-scrollbar { width: 4px; }
.dict-body::-webkit-scrollbar-thumb { background: #DCD6CA; border-radius: 4px; }

.dict-word { color: var(--brand); font-size: 22px; font-weight: 700; letter-spacing: -.01em; }
.dict-en { margin-top: 4px; font-size: 12px; color: var(--ink-3); line-height: 1.5; }
.dict-cn { margin-top: 10px; font-size: 14px; line-height: 1.7; color: var(--ink); }
.dict-placeholder { padding-top: 6px; font-size: 13px; color: var(--ink-3); line-height: 1.9; }

.dict-actions { flex: none; margin-top: 12px; }
.dict-btn { padding: 8px 16px; font-size: 14px; }
.quiz-card {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 20px 22px;
}
.quiz-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding-right: 4px;
  scrollbar-width: thin;
  scrollbar-color: #DCD6CA transparent;
}
.quiz-scroll::-webkit-scrollbar { width: 4px; }
.quiz-scroll::-webkit-scrollbar-thumb { background: #DCD6CA; border-radius: 4px; }
.q-title { color: var(--ink); font-weight: 600; margin-bottom: 12px; }
.fold {
  color: var(--brand); padding: 10px; text-align: center; cursor: pointer;
  border: 1px dashed var(--line); border-radius: 10px;
}
.score-card { position: relative; text-align: center; padding: 8px 0 16px; border-bottom: 1px solid var(--line-soft); margin-bottom: 16px; }
.score-stamp { position: absolute; right: 4px; top: 10px; }
.score { color: var(--green-ok); font-size: 36px; font-weight: 700; }
.wrong-bar { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--line-soft); }
.choice-list { display: flex; flex-direction: column; gap: 12px; }
.choice-card {
  padding: 16px 18px; border-radius: 12px;
  background: var(--surface-soft); border: 1px solid var(--line-soft);
  transition: transform 0.15s ease, border-color 0.15s ease;
}
.choice-card:hover { border-color: rgba(34,211,238,0.4); transform: scale(0.99); }
.choice-card.disabled { pointer-events: none; opacity: 0.6; }
.choice-title { color: var(--text-primary); font-weight: 600; font-size: 15px; }
.quota-tip { font-size: 12px; color: var(--amber-warn); font-weight: 400; margin-left: 6px; }
.regen-status {
  margin-top: 14px; padding: 14px; border-radius: 12px;
  display: flex; gap: 12px; align-items: center;
  background: rgba(34,211,238,0.06); border: 1px solid rgba(34,211,238,0.25);
  color: var(--text-primary); font-size: 14px;
}
.regen-pulse {
  width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0;
  background: var(--accent-grad);
  animation: regen-breathe 1.4s ease-in-out infinite;
}
@keyframes regen-breathe {
  0%, 100% { opacity: 0.4; transform: scale(0.8); }
  50% { opacity: 1; transform: scale(1.15); }
}
@media (prefers-reduced-motion: reduce) { .regen-pulse { animation: none; } }
@media (max-width: 1280px) {
  .layout { grid-template-columns: minmax(0, 1fr) 330px; gap: 28px; }
  .rail-left { display: none; }
}
@media (max-width: 992px) {
  /* 窄屏回到自然文档流：整页滚动，右栏展开 */
  .article-page { position: static; height: auto; overflow: visible; padding: 16px 14px 36px; }
  .layout { grid-template-columns: 1fr; gap: 16px; }
  .article-card { overflow: visible; padding: 24px 20px 26px; }
  .side { overflow: visible; }
  .quiz-card { flex: none; }
  .quiz-scroll { overflow: visible; }
  .article-title { font-size: 21px; }
  .passage { font-size: 16px; }
}
</style>
