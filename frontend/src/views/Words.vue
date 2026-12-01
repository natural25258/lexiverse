<template>
  <div class="page">
    <header class="page-head">
      <div>
        <h1 class="page-title">生词本</h1>
        <p class="sub-text">{{ total ? `共 ${total} 个词` : '阅读时点词即可收录' }}</p>
      </div>
      <div class="head-actions">
        <button class="btn-ghost" @click="addVisible = true">添加</button>
        <el-dropdown @command="onImportCmd">
          <button class="btn-ghost">
            批量导入
            <el-icon><ArrowDown /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="text">文本粘贴</el-dropdown-item>
              <el-dropdown-item command="file">Excel / CSV 上传</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>

    <div class="toolbar">
      <el-select v-model="statusFilter" class="status-select" @change="load(1)">
        <el-option label="全部状态" :value="-1" />
        <el-option label="新词" :value="0" />
        <el-option label="学习中" :value="1" />
        <el-option label="待巩固" :value="2" />
        <el-option label="已掌握" :value="3" />
      </el-select>
      <el-input v-model="keyword" placeholder="搜索单词" class="search" clearable
        @input="debouncedLoad" />
      <span class="count">当前 {{ items.length }} 条</span>
    </div>

    <!-- 桌面表格 / 移动卡片（DD-四 3） -->
    <GlassCard class="table-card">
      <div class="table-wrap scroll-area">
        <table v-if="items.length" class="word-table">
          <thead>
            <tr>
              <th>单词</th><th>释义</th><th>状态</th><th>下次复习</th><th>来源</th><th></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="w in items" :key="w.id" class="word-row">
              <td class="word-text">{{ w.text }}</td>
              <td class="def">{{ w.definition || '—' }}</td>
              <td><el-tag :type="statusType(w.status)" effect="plain" size="small">{{ statusText(w.status) }}</el-tag></td>
              <td class="sub-text">{{ w.nextReviewDate || '—' }}</td>
              <td class="sub-text">{{ sourceText(w.source) }}</td>
              <td class="cell-action">
                <el-button size="small" text type="danger" @click="remove(w)">删除</el-button>
              </td>
            </tr>
          </tbody>
        </table>
        <div v-else class="empty">
          <p class="empty-title">生词本还是空的</p>
          <p class="sub-text">阅读时点词收录，或从探索模式开始第一篇。</p>
          <button class="btn-cta mt-16" @click="$router.push('/generate')">去探索</button>
        </div>
      </div>
    </GlassCard>
    <el-pagination v-if="total > size" class="mt-16" layout="prev, pager, next" :total="total"
      :page-size="size" :current-page="page" @current-change="load" />

    <!-- 添加弹窗 -->
    <el-dialog v-model="addVisible" title="添加生词" width="400px">
      <el-input v-model="addText" placeholder="单词（必填）" size="large" />
      <el-input v-model="addDef" placeholder="释义（选填）" size="large" class="mt-16" />
      <template #footer>
        <el-button @click="addVisible = false">取消</el-button>
        <button class="btn-cta" @click="add">添加</button>
      </template>
    </el-dialog>

    <!-- 文本导入弹窗 -->
    <el-dialog v-model="importVisible" title="批量导入（每行一词，可选 释义）" width="480px">
      <el-input v-model="importText" type="textarea" :rows="8"
        placeholder="resilience&#10;advocate  v. 提倡" />
      <div v-if="importResult" class="mt-8 import-result">
        <span class="ok">新增 {{ importResult.added }}</span>
        <span class="sub-text">已存在 {{ importResult.duplicated }}</span>
        <template v-if="importResult.errors?.length">
          <span class="err">格式错误 {{ importResult.errors.length }}</span>
          <div class="err-detail scroll-area">
            <div v-for="(e, i) in importResult.errors.slice(0, 10)" :key="i" class="sub-text">
              第{{ e.line }}行：{{ e.text }}（{{ e.reason }}）
            </div>
          </div>
        </template>
      </div>
      <template #footer>
        <el-button @click="importVisible = false">关闭</el-button>
        <button class="btn-cta" :disabled="importing" @click="doImportText">
          {{ importing ? '导入中…' : '导入' }}
        </button>
      </template>
    </el-dialog>

    <input ref="fileInput" type="file" accept=".csv,.xlsx" hidden @change="onFile" />
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import GlassCard from '../components/GlassCard.vue'
import { wordApi } from '../api'
import { errMsg } from '../api/http'

defineOptions({ name: 'WordsView' })  // keep-alive 缓存（F6）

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

onMounted(() => load(1))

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
function statusType(s: number) {
  return (['info', 'primary', 'warning', 'success'] as any)[s] || 'info'
}
function sourceText(s: string) {
  return ({ manual: '手动', import: '导入', reading: '阅读', explore: '探索' } as any)[s] || s
}
</script>

<style scoped>
/* ---------- 页头 ---------- */
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}
.page-title { margin: 0 0 6px; }
.head-actions { display: flex; gap: 10px; flex: none; }

/* ---------- 筛选工具条 ---------- */
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  margin-bottom: 16px;
  background: var(--surface-soft);
  border: 1px solid var(--line-soft);
  border-radius: 16px;
}
.status-select { width: 140px; }
.search { max-width: 240px; }
.count { margin-left: auto; font-size: 12px; color: var(--ink-3); }

/* ---------- 表格 ---------- */
.table-card { padding: 2px 0 4px; }
.table-wrap { max-height: calc(100vh - 300px); }
.word-table { width: 100%; border-collapse: collapse; }
.word-table th {
  position: sticky;
  top: 0;
  z-index: 2;
  background: #fff;
  text-align: left;
  color: var(--ink-3);
  font-weight: 500;
  font-size: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line-soft);
  box-shadow: 0 1px 0 var(--line-soft);
}
.word-table td {
  padding: 14px 16px;
  border-bottom: 1px solid #F5F1E9;
  vertical-align: middle;
}
.word-row { transition: background .16s var(--ease); }
.word-row:hover { background: var(--surface-soft); }
.word-row:last-child td { border-bottom: none; }

.word-text { color: var(--brand); font-weight: 600; }
.def {
  color: var(--ink-2);
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.cell-action { text-align: right; }

.empty { padding: 56px 24px; text-align: center; }
.empty-title {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 600;
  color: var(--ink);
}
.import-result { display: flex; gap: 16px; align-items: baseline; flex-wrap: wrap; }
.import-result .ok { color: var(--green-ok); }
.import-result .err { color: var(--red-wrong); }
.err-detail { margin-top: 8px; max-height: 140px; }
@media (max-width: 992px) {
  .word-table th:nth-child(4), .word-table td:nth-child(4),
  .word-table th:nth-child(5), .word-table td:nth-child(5) { display: none; }
}
</style>
