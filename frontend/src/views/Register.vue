<template>
  <div class="bc auth">
    <header class="bc-top">
      <router-link class="bc-brand" to="/">
        <span class="zh">词境</span>
        <span class="en">LexiVerse</span>
      </router-link>
      <span style="flex:1"></span>
      <span class="bc-eyebrow">NO.001 — {{ year }}</span>
    </header>

    <main class="reg">
      <p class="bc-eyebrow">第一次来 · 三步就能开工</p>

      <h1 class="hero-title">
        <renzhen-write writer="sprout" size="46" width="400" lead="1.05">先存词，</renzhen-write>
      </h1>
      <div class="bc-under under-wrap">
        <renzhen-write writer="sprout" size="46" width="400" lead="1.05">再读文章。</renzhen-write>
        <svg viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true">
          <path pathLength="1" d="M4 7 C 56 3, 116 9, 196 4" />
        </svg>
      </div>

      <p class="lead">生词本决定文章难度。先挑一档，之后随时能改。</p>

      <form class="bc-form" @submit.prevent="submit">
        <div class="bc-field">
          <label class="bc-label" for="u">账号</label>
          <el-input id="u" v-model="username" placeholder="小写字母或数字，登录用" size="large"
            :disabled="loading" autocomplete="username" />
        </div>
        <div class="bc-field">
          <label class="bc-label" for="n">昵称</label>
          <el-input id="n" v-model="nickname" placeholder="首页怎么称呼你（选填）" size="large"
            :disabled="loading" />
        </div>
        <div class="bc-field">
          <label class="bc-label" for="p">密码</label>
          <el-input id="p" v-model="password" type="password" placeholder="至少 6 位" size="large"
            show-password :disabled="loading" autocomplete="new-password" />
        </div>

        <div class="bc-field">
          <span class="bc-label">难度档 · 决定生成文章的默认难度</span>
          <div class="bc-chips" role="group" aria-label="难度档">
            <button v-for="(label, key) in LEVEL_LABEL" :key="key" class="bc-chip" type="button"
              :aria-pressed="key === difficulty" @click="difficulty = key">
              {{ label }}
            </button>
          </div>
        </div>

        <div v-if="error" class="err">{{ error }}</div>

        <button class="bc-btn submit" type="submit" :disabled="loading">
          {{ loading ? '注册中…' : '注册' }} <span v-if="!loading">→</span>
        </button>

        <p class="bc-meta switch">
          已有账号？<router-link class="bc-link" to="/login">去登录</router-link>
        </p>
      </form>
    </main>

    <footer class="auth-foot">
      <span>今天由 <span class="who">认真的小学生</span> 值日</span>
      <span>词库 12,226 · 服务正常 <span class="ok">✔</span></span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { authApi } from '../api'
import { errMsg } from '../api/http'

const router = useRouter()
const username = ref('')
const nickname = ref('')
const password = ref('')
const difficulty = ref('CET6')
const LEVEL_LABEL: Record<string, string> = { CET4: '四级', CET6: '六级', KAOYAN: '考研', TOEFL: '托福' }
const error = ref('')
const loading = ref(false)
const year = new Date().getFullYear()

onMounted(() => document.body.classList.add('bc'))
onBeforeUnmount(() => document.body.classList.remove('bc'))

async function submit() {
  error.value = ''
  if (!/^\w{3,20}$/.test(username.value)) {
    error.value = '用户名须为 3~20 位字母数字下划线'
    return
  }
  if (password.value.length < 6) {
    error.value = '密码至少 6 位'
    return
  }
  loading.value = true
  try {
    await authApi.register({
      username: username.value,
      password: password.value,
      nickname: nickname.value || undefined,
      difficulty: difficulty.value,
    })
    router.push(`/login?username=${encodeURIComponent(username.value)}`)
  } catch (e) {
    error.value = errMsg(e)
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.auth { min-height: 100vh; display: flex; flex-direction: column; padding: 0 40px; max-width: 1240px; margin: 0 auto; }

.reg { flex: 1; width: 100%; max-width: 520px; margin: 0 auto; padding: 18px 0 22px; }

.hero-title { margin: 0; line-height: 1.05; }
.hero-title renzhen-write,
.under-wrap renzhen-write { display: block; line-height: 1.05; }
.under-wrap { display: inline-block; padding-bottom: 10px; }
.reg .bc-eyebrow { margin-bottom: 12px; }

.lead { color: var(--bc-ink-2); margin: 12px 0 22px; font-size: 15px; line-height: 1.8; }

/* 下划线用 viewBox 单位：520px 宽时放大 2.6 倍 */
.under-wrap svg path { stroke-width: 1; }

.err { margin-bottom: 16px; padding: 8px 12px; border-left: 2px solid var(--bc-pen); background: rgba(110, 42, 52, .06); color: var(--bc-pen); font-size: 13px; }

.submit { width: 240px; margin-top: 6px; }
.switch { margin-top: 16px; }

.auth-foot {
  display: flex;
  justify-content: space-between;
  border-top: 1px solid var(--bc-hair);
  padding: 10px 0 12px;
  font-size: 12px;
  color: var(--bc-ink-3);
}
.who { font-family: var(--bc-display); font-size: 16px; color: var(--bc-ink-2); }
.ok { color: var(--bc-green); }

@media (max-width: 900px) {
  .auth { padding: 0 20px; }
  .hero-title { font-size: 38px; }
  .submit { width: 100%; }
}
</style>
