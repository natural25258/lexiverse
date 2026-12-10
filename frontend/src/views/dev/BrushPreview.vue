<template>
  <div class="page">
    <div class="head">
      <h1>笔触预览</h1>
      <p class="sub-text">仅开发环境可见。三处接入的实际组件预览：生成等待的写词、复盘的勾叉、交卷的盖章。</p>
      <button class="btn-ghost small" @click="replay">全部重播 ↻</button>
    </div>

    <div class="grid" :key="round">
      <section class="demo-card">
        <h3>① 生成等待</h3>
        <p class="sub-text">Generate.vue 的 running-card</p>
        <div class="stage">
          <div class="running-text">正在为你写这一篇</div>
          <WriteWords :words="words" hint="文章 + 5 道真题式选择题，通常需要 30~60 秒，完成后自动跳转" />
        </div>
      </section>

      <section class="demo-card">
        <h3>② 复盘判分</h3>
        <p class="sub-text">QuestionItem.vue review 模式</p>
        <div class="stage left">
          <div class="q-item">
            <div class="q-head"><span class="q-seq">Q3</span><span class="q-flag ok">答对</span></div>
            <div class="q-stem">Why does the author mention the 2022 pilot study?</div>
            <div class="option correct">
              <span class="opt-key">B</span>
              <span class="opt-text">To show that the effect held across different regions.</span>
              <span class="opt-ink"><BrushMark kind="check" tone="green" :size="20" :delay="0" label="正确答案" /></span>
            </div>
          </div>

          <div class="q-item">
            <div class="q-head"><span class="q-seq">Q4</span><span class="q-flag bad">答错</span></div>
            <div class="q-stem">The word "arbitrary" in paragraph 3 is closest in meaning to…</div>
            <div class="option chosen-wrong">
              <span class="opt-key">A</span>
              <span class="opt-text">carefully calculated</span>
              <span class="opt-ink"><BrushMark kind="cross" :size="20" :delay="120" label="你的选择，答错" /></span>
            </div>
            <div class="option correct">
              <span class="opt-key">C</span>
              <span class="opt-text">based on personal judgement rather than rules</span>
              <span class="opt-ink"><BrushMark kind="check" tone="green" :size="20" :delay="240" label="正确答案" /></span>
            </div>
          </div>
        </div>
      </section>

      <section class="demo-card">
        <h3>③ 交卷盖章</h3>
        <p class="sub-text">ArticlePage.vue 的 score-card</p>
        <div class="stage">
          <div class="score-card">
            <span class="score">80</span>
            <span class="sub-text">分 · 用时 12:40</span>
            <InkStamp class="score-stamp" text="已批" :delay="140" />
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import WriteWords from '../../components/WriteWords.vue'
import BrushMark from '../../components/BrushMark.vue'
import InkStamp from '../../components/InkStamp.vue'

const round = ref(0)
const words = ref([
  'resilience', 'scrutiny', 'incentive', 'plausible',
  'notorious', 'undermine', 'consensus', 'empirical',
])

function replay() {
  round.value += 1
}
</script>

<style scoped>
.page { max-width: 1180px; margin: 0 auto; padding: 32px 24px 48px; }
.head { display: flex; align-items: flex-end; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
.head h1 { margin: 0; font-size: 22px; color: var(--ink); }
.head .sub-text { margin: 0; flex: 1; min-width: 320px; }
.btn-ghost.small { padding: 7px 14px; font-size: 13px; }

.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
.demo-card {
  padding: 20px 22px;
  border-radius: 20px;
  background: #fff;
  border: 1px solid var(--line);
  box-shadow: 0 1px 2px rgba(35, 30, 20, .04);
}
.demo-card h3 { margin: 0 0 4px; font-size: 15px; color: var(--ink); }
.demo-card > .sub-text { margin: 0 0 12px; font-size: 12px; }
.stage { min-height: 200px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; }
.stage.left { align-items: stretch; justify-content: flex-start; }

.running-text { color: var(--brand); font-size: 15px; font-weight: 600; }

.q-item { padding: 16px; border-radius: 16px; background: var(--surface-soft); border: 1px solid var(--line-soft); }
.q-item + .q-item { margin-top: 12px; }
.q-head { display: flex; justify-content: space-between; align-items: center; }
.q-seq { color: var(--brand); font-weight: 700; font-size: 12px; letter-spacing: .04em; }
.q-flag { font-size: 12px; padding: 3px 9px; border-radius: 999px; font-weight: 600; }
.q-flag.ok { color: var(--brand); background: var(--brand-soft); }
.q-flag.bad { color: var(--pen-red); background: rgba(110, 42, 52, .09); }
.q-stem { color: var(--ink); margin: 10px 0 12px; line-height: 1.7; font-size: 14px; }

.option {
  display: flex; align-items: flex-start; gap: 10px;
  padding: 10px 12px; margin-bottom: 8px;
  border-radius: 12px; border: 1px solid var(--line); background: #fff;
  font-size: 13px; line-height: 1.6;
}
.option:last-child { margin-bottom: 0; }
.option.correct { background: var(--brand-soft); border-color: var(--brand-2); }
.option.correct .opt-key { background: var(--brand); color: #fff; border-color: var(--brand); }
.option.chosen-wrong { background: rgba(199, 81, 75, .08); border-color: rgba(199, 81, 75, .45); }
.option.chosen-wrong .opt-key { background: var(--red-wrong); color: #fff; border-color: var(--red-wrong); }
.opt-key {
  flex: none; width: 22px; height: 22px; border-radius: 50%;
  border: 1px solid var(--line); display: grid; place-items: center;
  font-size: 12px; font-weight: 700; color: var(--ink-3);
}
.opt-text { flex: 1; color: var(--ink-2); }
.opt-ink { flex: none; margin-top: 2px; }

.score-card {
  position: relative; width: 100%; text-align: center;
  padding: 22px 0 24px; border-radius: 16px;
  background: var(--surface-soft); border: 1px solid var(--line-soft);
}
.score { color: var(--green-ok); font-size: 36px; font-weight: 700; }
.score-stamp { position: absolute; right: 18px; top: 16px; }

@media (max-width: 992px) { .grid { grid-template-columns: 1fr; } }
</style>
