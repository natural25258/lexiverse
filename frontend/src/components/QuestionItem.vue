<template>
  <div class="q-item" :class="{ wrong: isWrong, missing: isMissing }">
    <div class="q-head">
      <span class="q-seq">Q{{ q.seq }}</span>
      <span v-if="mode === 'review'" class="q-flag">
        {{ isMissing ? '未作答' : isCorrect ? '✓' : '✗' }}
      </span>
    </div>
    <div class="q-stem">{{ q.stem }}</div>

    <div class="options">
      <div v-for="opt in q.options" :key="opt.key" class="option"
        :class="optionClass(opt.key)" @click="pick(opt.key)">
        <span class="opt-key">{{ opt.key }}</span>
        <span class="opt-text">{{ opt.text }}</span>
        <span v-if="mode === 'review' && opt.key === q.answer" class="opt-mark ok">正确</span>
        <span v-else-if="mode === 'review' && opt.key === myChoice && !isCorrect" class="opt-mark bad">你的选择</span>
      </div>
    </div>

    <!-- 复盘：定位句 + 解析 + 考察词（仅已解锁时展示） -->
    <template v-if="mode === 'review' && q.evidence">
      <div class="evidence clickable" @click="$emit('locate', q.evidence)">
        📍 {{ q.evidence }}
      </div>
      <div v-if="q.explanation" class="explain">💬 {{ q.explanation }}</div>
      <div v-if="q.relatedWords?.length" class="related sub-text">
        📖 考察词：{{ q.relatedWords.join(' · ') }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  q: any
  mode: 'practice' | 'exam' | 'review'
  draft?: string
  myChoice?: string | null
}>()
const emit = defineEmits<{
  (e: 'pick', choice: string): void
  (e: 'locate', evidence: string): void
}>()

const isCorrect = computed(() =>
  props.mode === 'review' && props.myChoice != null && props.myChoice === props.q.answer
)
const isWrong = computed(() =>
  props.mode === 'review' && props.myChoice != null && props.myChoice !== props.q.answer
)
const isMissing = computed(() => props.mode === 'review' && props.myChoice == null)

/** 训练模式：answer 已由后端返回，即时判分（P3） */
function optionClass(key: string) {
  const chosen = props.mode === 'review'
    ? props.myChoice
    : props.draft
  if (props.mode === 'review') {
    if (key === props.q.answer) return 'correct'
    if (key === chosen) return 'chosen-wrong'
    return ''
  }
  // 训练：选中即判分；实战：仅选中态
  if (chosen === key) {
    if (props.mode === 'practice' && props.q.answer) {
      return key === props.q.answer ? 'correct' : 'chosen-wrong'
    }
    return 'chosen'
  }
  if (props.mode === 'practice' && props.q.answer && key === props.q.answer && chosen) {
    return 'correct'
  }
  return ''
}

function pick(key: string) {
  if (props.mode === 'review') return
  emit('pick', key)
}
</script>

<style scoped>
.q-item {
  padding: 14px; border-radius: 12px; margin-bottom: 12px;
  background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.05);
}
.q-item.wrong { border-color: rgba(248,113,113,0.5); }
.q-item.missing { border-color: rgba(245,158,11,0.4); }
.q-head { display: flex; justify-content: space-between; align-items: center; }
.q-seq { color: #67E8F9; font-weight: 700; font-size: 13px; }
.q-flag.ok { color: var(--green-ok); }
.q-flag.bad, .q-flag.wrong { color: var(--red-wrong); }
.q-stem { color: var(--text-primary); margin: 8px 0 12px; line-height: 1.6; font-size: 14px; }
.options { display: flex; flex-direction: column; gap: 6px; }
.option {
  display: flex; align-items: baseline; gap: 8px; padding: 8px 10px; border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.06); cursor: pointer; font-size: 13px;
}
.option:hover { background: rgba(255,255,255,0.04); }
.option.correct {
  background: rgba(52,211,153,0.12); border-color: rgba(52,211,153,0.4); color: #A7F3D0;
}
.option.chosen { background: rgba(34,211,238,0.12); border-color: rgba(34,211,238,0.4); }
.option.chosen-wrong {
  background: rgba(248,113,113,0.1); border-color: rgba(248,113,113,0.4);
}
.opt-key { color: var(--text-secondary); font-weight: 700; min-width: 14px; }
.opt-text { color: var(--text-article); flex: 1; }
.opt-mark { font-size: 11px; }
.opt-mark.ok { color: var(--green-ok); }
.opt-mark.bad { color: var(--red-wrong); }
.evidence {
  margin-top: 10px; padding: 8px 10px; font-size: 13px; color: var(--text-secondary);
  background: rgba(34,211,238,0.06); border-left: 2px solid rgba(34,211,238,0.5);
  border-radius: 4px; line-height: 1.5;
}
.explain { margin-top: 8px; font-size: 13px; color: var(--text-secondary); line-height: 1.6; }
.related { margin-top: 8px; font-size: 12px; }
</style>
