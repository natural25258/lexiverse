<template>
  <div class="q-item" :class="{ wrong: isWrong, missing: isMissing }">
    <div class="q-head">
      <span class="q-seq">Q{{ q.seq }}</span>
      <span v-if="mode === 'review'" class="q-flag" :class="isMissing ? 'miss' : isCorrect ? 'ok' : 'bad'">
        {{ isMissing ? '未作答' : isCorrect ? '答对' : '答错' }}
      </span>
    </div>

    <div class="q-stem">{{ q.stem }}</div>

    <div class="options">
      <div v-for="opt in q.options" :key="opt.key" class="option"
        :class="optionClass(opt.key)" @click="pick(opt.key)">
        <span class="opt-key">{{ opt.key }}</span>
        <span class="opt-text">{{ opt.text }}</span>
        <span v-if="mode === 'review' && opt.key === q.answer" class="opt-ink">
          <BrushMark kind="check" tone="green" :size="18" :delay="(q.seq || 0) * 110" label="正确答案" />
        </span>
        <span v-else-if="mode === 'review' && opt.key === myChoice && !isCorrect" class="opt-ink">
          <BrushMark kind="cross" :size="18" :delay="(q.seq || 0) * 110 + 70" label="你的选择，答错" />
        </span>
      </div>
    </div>

    <!-- 复盘：定位句 + 解析 + 考察词（仅已解锁时展示） -->
    <template v-if="mode === 'review' && q.evidence">
      <div class="evidence clickable" @click="$emit('locate', q.evidence)">
        <span class="ev-label">原文</span>
        <span class="ev-text">{{ q.evidence }}</span>
      </div>
      <div v-if="q.explanation" class="explain">
        <span class="ex-label">解析</span>
        <span>{{ q.explanation }}</span>
      </div>
      <div v-if="q.relatedWords?.length" class="related">
        考察词：{{ q.relatedWords.join(' · ') }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import BrushMark from './BrushMark.vue'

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
  padding: 18px 18px 16px;
  border-radius: 16px;
  margin-bottom: 14px;
  background: var(--surface-soft);
  border: 1px solid var(--line-soft);
  transition: border-color .2s var(--ease), background .2s var(--ease);
}
.q-item:last-child { margin-bottom: 0; }
.q-item.wrong { border-color: rgba(199, 81, 75, .35); }
.q-item.missing { border-color: rgba(200, 135, 27, .3); }

.q-head { display: flex; justify-content: space-between; align-items: center; }
.q-seq {
  color: var(--brand);
  font-weight: 700;
  font-size: 12px;
  letter-spacing: .04em;
}
.q-flag {
  font-size: 12px;
  padding: 3px 9px;
  border-radius: 999px;
  font-weight: 600;
}
.q-flag.ok { color: var(--brand); background: var(--brand-soft); }
.q-flag.bad { color: var(--pen-red); background: rgba(110, 42, 52, .09); }
.q-flag.miss { color: var(--amber-warn); background: rgba(200, 135, 27, .12); }

.q-stem {
  color: var(--ink);
  margin: 10px 0 14px;
  line-height: 1.75;
  font-size: 15px;
}

.options { display: flex; flex-direction: column; gap: 8px; }

.option {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 14px;
  border-radius: 12px;
  border: 1px solid var(--line);
  background: #fff;
  cursor: pointer;
  font-size: 14px;
  line-height: 1.6;
  transition: border-color .18s var(--ease), background .18s var(--ease), transform .18s var(--ease);
}
.option:hover { border-color: #DCD3C3; transform: translateY(-1px); }

.option.chosen {
  background: var(--brand-soft);
  border-color: var(--brand-2);
}
.option.correct {
  background: var(--brand-soft);
  border-color: var(--brand-2);
}
.option.correct .opt-key { background: var(--brand); color: #fff; border-color: var(--brand); }
.option.chosen-wrong {
  background: rgba(199, 81, 75, .08);
  border-color: rgba(199, 81, 75, .45);
}
.option.chosen-wrong .opt-key { background: var(--red-wrong); color: #fff; border-color: var(--red-wrong); }

.opt-key {
  flex: none;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: 1px solid var(--line);
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  color: var(--ink-3);
  transition: all .18s var(--ease);
}
.opt-text { flex: 1; color: var(--ink-2); }

.opt-mark { flex: none; font-size: 11px; font-weight: 600; padding-top: 2px; }
.opt-mark.ok { color: var(--brand); }
.opt-mark.bad { color: var(--red-wrong); }
.opt-ink { flex: none; margin-top: 2px; }

.evidence {
  margin-top: 14px;
  padding: 11px 14px;
  font-size: 13px;
  color: var(--ink-2);
  background: #fff;
  border-left: 3px solid var(--warm);
  border-radius: 6px;
  line-height: 1.7;
}
.ev-label {
  display: inline-block;
  font-size: 11px;
  color: var(--ink-3);
  margin-right: 8px;
}

.explain {
  margin-top: 10px;
  font-size: 13px;
  color: var(--ink-2);
  line-height: 1.75;
}
.ex-label {
  font-size: 11px;
  color: var(--ink-3);
  margin-right: 8px;
}

.related { margin-top: 10px; font-size: 12px; color: var(--ink-3); }
</style>
