<template>
  <div class="bc dash history">
    <main class="wrap">
      <section class="head">
        <p class="bc-eyebrow">NO.004 — 共 {{ total }} 篇</p>
        <h1 class="title">
          <renzhen-write writer="sprout" size="44" width="520" lead="1.05">读过的，都在这。</renzhen-write>
        </h1>
        <p class="bc-lead">同一篇可以反复读，交过卷的那次会记下分数。</p>
      </section>

      <section v-if="items.length" class="bc-sec">
        <div class="bc-sec-head">
          <span class="no">01</span>
          <h2>按最近打开排</h2>
          <span class="more">{{ total }} 篇</span>
        </div>
        <div
          v-for="a in items"
          :key="a.id"
          class="bc-row"
          role="link"
          tabindex="0"
          @click="open(a.id)"
          @keyup.enter="open(a.id)"
        >
          <div class="row-main">
            <p class="row-title">{{ a.title }}</p>
            <p class="bc-row-sub">
              {{ a.difficulty }} · {{ a.wordCount }} 词 · {{ a.questionCount }} 题 ·
              {{ a.source === 'EXPLORE' ? '探索' : '选词' }} · {{ shortTime(a.createdAt) }}
            </p>
          </div>
          <span class="row-go">继续读 →</span>
        </div>
      </section>

      <section v-else class="bc-sec empty">
        <p class="empty-title">还没有阅读记录</p>
        <p class="bc-lead">生成第一篇文章，把你的生词读进语境里。</p>
        <router-link class="bc-btn mt" to="/generate">生成第一篇 →</router-link>
      </section>

      <div v-if="total > size" class="pager">
        <button class="bc-btn-ghost" :disabled="page <= 1" @click="load(page - 1)">上一页</button>
        <span class="pager-no">{{ page }} / {{ Math.ceil(total / size) }}</span>
        <button class="bc-btn-ghost" :disabled="page >= Math.ceil(total / size)" @click="load(page + 1)">下一页</button>
      </div>
    </main>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { articleApi } from '../api'
import { errMsg } from '../api/http'
import { ElMessage } from 'element-plus'

const router = useRouter()
const items = ref<any[]>([])
const total = ref(0)
const page = ref(1)
const size = 10

onMounted(() => {
  document.body.classList.add('bc')
  load(1)
})
onBeforeUnmount(() => document.body.classList.remove('bc'))

async function load(p = 1) {
  page.value = p
  try {
    const d: any = await articleApi.list(p, size)
    items.value = d.items
    total.value = d.total
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

function open(id: number) {
  router.push(`/article/${id}`)
}

function shortTime(s: string) {
  return (s || '').slice(0, 10)
}
</script>

<style scoped>
.wrap { width: 100%; max-width: 1240px; margin: 0 auto; padding: 18px 40px 40px; }

.head { padding: 10px 0 6px; }
.title { margin: 8px 0 12px; }

.row-main { flex: 1; min-width: 0; }
.row-title {
  margin: 0 0 4px;
  font-size: 17px;
  line-height: 1.5;
  color: var(--bc-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.row-go { flex: none; font-size: 13px; color: var(--bc-ink-3); transition: color .16s, transform .16s; }
.bc-row:hover .row-go { color: var(--bc-pen); transform: translateX(3px); }

.bc-sec-head .more { font-family: var(--bc-hand); font-size: 15px; color: var(--bc-ink-3); padding: 0; }

.empty { padding: 34px 0 10px; }
.empty-title { margin: 0 0 8px; font-family: var(--bc-display); font-size: 22px; }
.mt { margin-top: 16px; }

.pager { display: flex; align-items: center; gap: 16px; padding: 4px 0 24px; }
.pager-no { font-family: var(--bc-hand); font-size: 18px; color: var(--bc-ink-3); }

@media (max-width: 900px) {
  .wrap { padding: 12px 18px 30px; }
}
</style>
