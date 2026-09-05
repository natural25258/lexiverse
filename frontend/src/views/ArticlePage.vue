<template>
  <div class="page article-page">
    <!-- 顶栏：模式切换 / 计时器 / 进度 -->
    <div class="flex-between mb-16">
      <div class="flex gap-12">
        <el-button text @click="$router.back()">← 返回</el-button>
        <el-tag v-if="store.mode === 'EXAM_RUNNING' || store.mode === 'EXAM_SUBMIT'"
          type="warning" effect="dark" round>实战模式</el-tag>
        <el-tag v-else effect="plain" round>{{ reviewMode ? '复盘' : '训练模式' }}</el-tag>
      </div>
      <div class="flex gap-12">
        <!-- P1：实战进行中隐藏切换按钮 -->
        <template v-if="store.mode === 'EXAM_RUNNING'">
          <span class="timer" :class="{ danger: overtimeWarn }">{{ timerText }}</span>
          <span class="sub-text">已答 {{ store.answeredCount }}/{{ questions.length }}</span>
          <button class="btn-cta" @click="confirmSubmit">交卷</button>
        </template>
        <template v-else-if="!reviewMode">
          <button class="btn-cta" @click="store.mode = 'EXAM_READY'">开始实战</button>
        </template>
        <template v-else>
          <button class="btn-cta" @click="backToPractice">切回训练模式</button>
        </template>
      </div>
    </div>

    <!-- P2：软约束提示条（不弹窗打断） -->
    <div v-if="overtimeWarn" class="overtime-tip">时间已到，可继续完成作答（不会强制收卷）</div>

    <div class="layout">
      <!-- 文章正文 -->
      <GlassCard class="article-card">
        <div class="scroll-area article-scroll">
          <h1 class="article-title">{{ article.title }}</h1>
          <p class="meta sub-text">
            {{ article.wordCount }} 词 · {{ article.difficulty }} ·
            {{ article.source === 'EXPLORE' ? '探索' : '选词生成' }}
          </p>
          <!-- 复盘模式：原文默认折叠（R3），点定位句展开 -->
          <div v-if="reviewMode && !showPassage" class="fold clickable" @click="showPassage = true">
            展开原文 ▾
          </div>
          <div v-show="!reviewMode || showPassage" ref="passageRef" class="passage"
            @click="onWordClick">
            <span v-for="(seg, i) in segments" :key="i" :class="{ 'seg-target': seg.target }">
              <template v-if="seg.target">
                <span v-for="(tk, j) in seg.tokens" :key="j" class="target-word">{{ tk }}</span>
              </template>
              <template v-else>{{ seg.text }}</template>
            </span>
          </div>
        </div>
      </GlassCard>

      <!-- 右侧：训练=释义小窗；实战=答题区 -->
      <div class="side">
        <!-- 释义小窗（训练/复盘可用，实战锁定 DD-二 2） -->
        <GlassCard v-if="store.mode === 'PRACTICE' || reviewMode" class="dict-card">
          <div v-if="dictLoading" class="dict-skeleton sub-text">查询中…</div>
          <template v-else-if="dict">
            <div class="dict-word">{{ dict.word }}</div>
            <div v-if="dict.en" class="dict-en sub-text">{{ dict.en }}</div>
            <div v-if="dict.cn" class="dict-cn">{{ dict.cn }}</div>
            <div v-if="!dict.en && !dict.cn" class="sub-text">暂无释义</div>
            <div class="mt-16">
              <button v-if="!dict.inWordbook" class="btn-cta" style="padding: 8px 16px; font-size: 14px"
                @click="collect">加入生词本</button>
              <el-button v-else size="small" disabled plain>已在生词本</el-button>
            </div>
          </template>
          <div v-else class="sub-text dict-empty">点击文中任意单词查看释义</div>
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
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import GlassCard from '../components/GlassCard.vue'
import QuestionItem from '../components/QuestionItem.vue'
import { articleApi, quizApi, wordApi, reviewApi } from '../api'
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

const practiceOpen = ref(false)
const showPassage = ref(false)
const dict = ref<any>(null)
const dictLoading = ref(false)
const examMinutes = ref(5)
const batchReviewing = ref(false)

let dictTimer: ReturnType<typeof setTimeout> | null = null
let tickTimer: ReturnType<typeof setInterval> | null = null

/** [[word]] 标记解析为段落 segments */
const segments = computed(() => {
  const content: string = article.value.content || ''
  const out: { target: boolean; text?: string; tokens?: string[] }[] = []
  const re = /\[\[([^\]]+)\]\]/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(content))) {
    if (m.index > last) out.push({ target: false, text: content.slice(last, m.index) })
    out.push({ target: true, tokens: m[1].split(/(\s+)/) })
    last = m.index + m[0].length
  }
  if (last < content.length) out.push({ target: false, text: content.slice(last) })
  return out
})

const reviewMode = computed(() => store.mode === 'REVIEW')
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

onMounted(async () => {
  store.reset()
  const id = Number(route.params.id)
  try {
    const data: any = await articleApi.detail(id)
    article.value = data.article
    words.value = data.words
    questions.value = data.questions
    lastAttempt.value = data.lastAttempt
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
  } catch (e) {
    ElMessage.error(errMsg(e))
    router.back()
  }
})

onUnmounted(() => {
  if (tickTimer) clearInterval(tickTimer)
})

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
  if (el.tagName !== 'SPAN') return
  const text = (el.textContent || '').trim()
  const word = text.replace(/[^A-Za-z'-]/g, '')
  if (!word || word.length < 2) return
  if (dictTimer) clearTimeout(dictTimer)
  // F3：300ms 防抖
  dictTimer = setTimeout(() => lookup(word.toLowerCase()), 300)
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
function startExam() {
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
  } catch (e) {
    ElMessage.error(errMsg(e))
    store.mode = 'EXAM_RUNNING'  // 判分失败回到作答，草稿还在
  }
}

function backToPractice() {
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
.article-page { max-width: 1280px; }
.layout { display: grid; grid-template-columns: 1fr 400px; gap: 16px; align-items: start; }
.article-card { padding: 28px 32px; }
.article-title { color: #fff; font-size: 22px; margin: 0 0 6px; }
.article-scroll { max-height: calc(100vh - 190px); }
.passage {
  color: var(--text-article); font-size: 16px; line-height: 2;
  white-space: pre-wrap; margin-top: 12px;
}
.seg-target .target-word { margin: 0 1px; }
.timer { font-size: 20px; font-weight: 700; color: var(--text-primary); font-variant-numeric: tabular-nums; }
.timer.danger { color: var(--red-wrong); }
.overtime-tip {
  background: rgba(245, 158, 11, 0.12);
  border: 1px solid rgba(245, 158, 11, 0.35);
  color: #FCD34D; border-radius: 10px; padding: 8px 14px; font-size: 13px; margin-bottom: 12px;
}
.side { display: flex; flex-direction: column; gap: 16px; }
.dict-card { padding: 20px; position: sticky; top: 72px; }
.dict-word { color: #67E8F9; font-size: 20px; font-weight: 700; }
.dict-en { margin-top: 8px; font-size: 13px; }
.dict-cn { margin-top: 6px; color: var(--text-primary); line-height: 1.6; }
.dict-empty, .dict-skeleton { padding: 12px 0; text-align: center; }
.quiz-card { padding: 20px; }
.quiz-scroll { max-height: calc(100vh - 190px); }
.q-title { color: #fff; font-weight: 600; margin-bottom: 12px; }
.fold {
  color: #67E8F9; padding: 10px; text-align: center; cursor: pointer;
  border: 1px dashed rgba(255,255,255,0.15); border-radius: 10px;
}
.score-card { text-align: center; padding: 8px 0 16px; border-bottom: 1px solid rgba(255,255,255,0.08); margin-bottom: 16px; }
.score { color: var(--green-ok); font-size: 36px; font-weight: 700; }
.wrong-bar { margin-top: 16px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,0.08); }
@media (max-width: 992px) {
  .layout { grid-template-columns: 1fr; }
  .dict-card { position: static; order: -1; }  /* 移动端小窗置顶（简化处理底部抽屉） */
}
</style>
