<template>
  <div class="bc dash words">
    <main class="wrap">
      <section class="head">
        <div class="head-main">
          <p class="bc-eyebrow">NO.003 — 共 {{ total }} 个词</p>
          <h1 class="title">
            <renzhen-write writer="sprout" size="44" width="420" lead="1.05">存下来的词。</renzhen-write>
          </h1>
          <p class="bc-lead">阅读时点一下就能收进来，也可以手动加、粘贴一段、上传表格。</p>
        </div>
        <div class="head-actions">
          <router-link class="bc-btn" to="/generate">用它生成一篇 →</router-link>
          <el-dropdown @command="onImportCmd">
            <button class="bc-btn-ghost">批量导入</button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="text">文本粘贴</el-dropdown-item>
                <el-dropdown-item command="file">Excel / CSV 上传</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <button class="bc-btn-ghost" @click="addVisible = true">添加</button>
        </div>
      </section>

      <div class="bar">
        <span class="bc-label inline">状态</span>
        <div class="bc-chips">
          <button
            v-for="f in FILTERS"
            :key="f.value"
            class="bc-chip"
            :aria-pressed="statusFilter === f.value"
            @click="setFilter(f.value)"
          >{{ f.label }}</button>
        </div>
        <el-input
          v-model="keyword"
          class="search"
          placeholder="搜索单词或释义"
          clearable
          @input="debouncedLoad"
        />
      </div>

      <section v-if="items.length" class="bc-sec">
        <div class="bc-sec-head">
          <span class="no">01</span>
          <h2>按收录时间排</h2>
          <span class="more">显示 {{ items.length }} / {{ total }}</span>
        </div>
        <div v-for="w in items" :key="w.id" class="bc-row word-row">
          <div class="row-main">
            <p class="word-text">{{ w.text }}</p>
            <p class="bc-row-sub">{{ w.definition || '还没有释义' }}</p>
          </div>
          <span class="word-status" :class="'s' + w.status">{{ statusText(w.status) }}</span>
          <span class="word-date">{{ w.nextReviewDate || '—' }}</span>
          <button class="word-del" @click="remove(w)">删除</button>
        </div>
      </section>

      <section v-else class="bc-sec empty">
        <p class="empty-title">{{ keyword ? '没找到这个单词' : '生词本还是空的' }}</p>
        <p class="bc-lead">{{ keyword ? '换个写法，或者直接生成一篇新文章边读边收。' : '阅读时点词收录，或从探索模式开始第一篇。' }}</p>
        <router-link v-if="!keyword" class="bc-btn mt" to="/generate">去探索 →</router-link>
      </section>

      <div v-if="total > size" class="pager">
        <button class="bc-btn-ghost" :disabled="page <= 1" @click="load(page - 1)">上一页</button>
        <span class="pager-no">{{ page }} / {{ Math.ceil(total / size) }}</span>
        <button class="bc-btn-ghost" :disabled="page >= Math.ceil(total / size)" @click="load(page + 1)">下一页</button>
      </div>
    </main>

    <el-dialog v-model="addVisible" title="添加生词" width="400px">
      <el-input v-model="addText" placeholder="单词（必填）" size="large" />
      <el-input v-model="addDef" placeholder="释义（选填）" size="large" class="mt-16" />
      <template #footer>
        <el-button @click="addVisible = false">取消</el-button>
        <button class="bc-btn" @click="add">添加</button>
      </template>
    </el-dialog>

    <el-dialog v-model="importVisible" title="批量导入（每行一词，可选 释义）" width="480px">
      <el-input v-model="importText" type="textarea" :rows="8"
        placeholder="resilience&#10;advocate  v. 提倡" />
      <div v-if="importResult" class="mt-8 import-result">
        <span class="ok">新增 {{ importResult.added }}</span>
        <span class="bc-row-sub">已存在 {{ importResult.duplicated }}</span>
        <template v-if="importResult.errors?.length">
          <span class="err">格式错误 {{ importResult.errors.length }}</span>
          <div class="err-detail scroll-area">
            <div v-for="(e, i) in importResult.errors.slice(0, 10)" :key="i" class="bc-row-sub">
              第{{ e.line }}行：{{ e.text }}（{{ e.reason }}）
            </div>
          </div>
        </template>
      </div>
      <template #footer>
        <el-button @click="importVisible = false">关闭</el-button>
        <button class="bc-btn" :disabled="importing" @click="doImportText">
          {{ importing ? '导入中…' : '导入' }}
        </button>
      </template>
    </el-dialog>

    <input ref="fileInput" type="file" accept=".csv,.xlsx" hidden @change="onFile" />
  </div>
</template>

<script setup lang="ts">
import { onActivated, onBeforeUnmount, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { wordApi } from '../api'
import { errMsg } from '../api/http'

defineOptions({ name: 'WordsView' })  // keep-alive 缓存（F6）

const FILTERS = [
  { label: '全部', value: -1 },
  { label: '新词', value: 0 },
  { label: '学习中', value: 1 },
  { label: '待巩固', value: 2 },
  { label: '已掌握', value: 3 },
]

const items = ref<any[]>([])
const total = ref(0)
const page = ref(1)
const size = 50
const statusFilter = ref(-1)
const keyword = ref('')

const addVisible = ref(false)
const addText = ref('')
const addDef = ref('')
const importVisible = ref(false)
const importText = ref('')
const importResult = ref<any>(null)
const importing = ref(false)
const fileInput = ref<HTMLInputElement>()

let debounceTimer: ReturnType<typeof setTimeout> | null = null

onMounted(() => {
  document.body.classList.add('bc')
  load(1)
})
onBeforeUnmount(() => document.body.classList.remove('bc'))
// keep-alive 缓存：回到本页时刷新，避免看到旧数据
onActivated(() => { document.body.classList.add('bc'); load(page.value) })

async function load(p = 1) {
  page.value = p
  try {
    const data: any = await wordApi.list({
      page: p,
      size,
      status: statusFilter.value >= 0 ? statusFilter.value : undefined,
      keyword: keyword.value || undefined,
    })
    items.value = data.items
    total.value = data.total
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

function setFilter(v: number) {
  statusFilter.value = v
  load(1)
}

/** F 系列：搜索防抖 */
function debouncedLoad() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => load(1), 300)
}

async function add() {
  if (!addText.value.trim()) return
  try {
    const r: any = await wordApi.add({ text: addText.value.trim(), definition: addDef.value || undefined })
    if (r.duplicated) ElMessage.info('已在生词本')
    else ElMessage.success('已添加')
    addVisible.value = false
    addText.value = ''
    addDef.value = ''
    load(1)
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

async function remove(w: any) {
  try {
    await ElMessageBox.confirm(`删除「${w.text}」？可在再次收录时恢复`, '删除生词', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch { return }
  try {
    await wordApi.remove(w.id)
    ElMessage.success('已删除')
    load(page.value)
  } catch (e) {
    ElMessage.error(errMsg(e))
  }
}

function onImportCmd(cmd: string) {
  if (cmd === 'text') {
    importResult.value = null
    importText.value = ''
    importVisible.value = true
  } else {
    fileInput.value?.click()
  }
}

async function doImportText() {
  if (!importText.value.trim()) return
  importing.value = true
  try {
    importResult.value = await wordApi.importText(importText.value)
    load(1)
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    importing.value = false
  }
}

async function onFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]
  if (!file) return
  if (file.size > 2 * 1024 * 1024) {
    ElMessage.error('文件超过 2MB 上限')
    return
  }
  try {
    const r: any = await wordApi.importFile(file)
    importResult.value = r
    importVisible.value = true
    load(1)
  } catch (e) {
    ElMessage.error(errMsg(e))
  } finally {
    ;(ev.target as HTMLInputElement).value = ''
  }
}

function statusText(s: number) {
  return ['新词', '学习中', '待巩固', '已掌握'][s] || '新词'
}
</script>

<style scoped>
.wrap { width: 100%; max-width: 1240px; margin: 0 auto; padding: 18px 40px 40px; }

.head { display: flex; align-items: flex-end; gap: 24px; padding: 6px 0 2px; }
.head-main { flex: 1; min-width: 0; }
.title { margin: 8px 0 12px; }
.head-actions { display: flex; gap: 10px; flex: none; padding-bottom: 14px; }

.bar { display: flex; align-items: center; gap: 16px; padding: 12px 0; border-top: 1px solid var(--bc-hair); }
.bc-label.inline { margin: 0; flex: none; }
.search { max-width: 260px; margin-left: auto; }

.word-row {
  align-items: center;
  grid-template-columns: minmax(0, 1fr) 72px 104px 56px;
  gap: 20px;
  padding: 12px 0;
}
.row-main { flex: 1; min-width: 0; }
.word-text { margin: 0 0 4px; font-size: 20px; line-height: 1.4; color: var(--bc-ink); }
.word-status {
  flex: none;
  width: 64px;
  font-size: 12px;
  color: var(--bc-ink-2);
  border: 1px solid var(--bc-hair);
  text-align: center;
  padding: 3px 0;
}
.word-status.s3 { color: var(--bc-green); border-color: rgba(61, 90, 42, .35); }
.word-status.s2 { color: var(--bc-pen); border-color: rgba(110, 42, 52, .3); }
.word-date {
  flex: none;
  width: 96px;
  font-family: var(--bc-hand);
  font-size: 17px;
  color: var(--bc-ink-3);
  text-align: right;
}
.word-del {
  flex: none;
  width: 56px;
  text-align: right;
  border: 0;
  background: none;
  font: inherit;
  font-size: 13px;
  color: var(--bc-ink-3);
  cursor: pointer;
  padding: 6px 0;
}
.word-del:hover { color: var(--bc-pen); }

.empty { padding: 34px 0 10px; }
.empty-title { margin: 0 0 8px; font-family: var(--bc-display); font-size: 22px; }
.mt { margin-top: 16px; }

.pager { display: flex; align-items: center; gap: 16px; padding: 4px 0 24px; }
.pager-no { font-family: var(--bc-hand); font-size: 18px; color: var(--bc-ink-3); }

.import-result { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.import-result .ok { color: var(--bc-green); font-size: 13px; }
.import-result .err { color: var(--bc-pen); font-size: 13px; }
.err-detail { width: 100%; max-height: 120px; overflow: auto; }

@media (max-width: 900px) {
  .wrap { padding: 12px 18px 30px; }
  .head { flex-direction: column; align-items: flex-start; gap: 0; }
  .head-actions { padding-bottom: 4px; flex-wrap: wrap; }
  .bar { flex-wrap: wrap; }
  .search { max-width: none; margin-left: 0; width: 100%; }
  .word-date { display: none; }
}
</style>
