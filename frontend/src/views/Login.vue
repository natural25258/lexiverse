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

    <main class="auth-main">
      <section class="pane">
        <p class="bc-eyebrow">CET6 · 每天十分钟</p>

        <h1 class="hero-title">
          <renzhen-write writer="sprout" size="50" width="420" lead="1.05">把生词，</renzhen-write>
        </h1>
        <div class="bc-under under-wrap">
          <renzhen-write writer="sprout" size="50" width="420" lead="1.05">读成故事。</renzhen-write>
          <svg viewBox="0 0 200 12" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M4 7 C 56 3, 116 9, 196 4" /></svg>
        </div>

        <p class="lead">登录后接着读你昨天那篇，手机上看到的进度也在。到期词会在首页等你。</p>

        <form class="bc-form" @submit.prevent="submit">
          <div class="bc-field">
            <label class="bc-label" for="u">账号</label>
            <el-input id="u" v-model="username" placeholder="小写字母或数字，登录用" size="large"
              :disabled="loading" autocomplete="username" />
          </div>
          <div class="bc-field">
            <label class="bc-label" for="p">密码</label>
            <el-input id="p" v-model="password" type="password" placeholder="至少 6 位" size="large"
              show-password :disabled="loading" autocomplete="current-password" @keyup.enter="submit" />
          </div>

          <label class="check">
            <input v-model="remember" type="checkbox" class="check-input" />
            <span class="check-box" aria-hidden="true">
              <svg viewBox="0 0 16 16"><path pathLength="1" d="M3 8.4 C 4.6 10, 5.8 11.4, 6.6 12.2 C 8.4 9.4, 10.6 6, 13.4 3" /></svg>
            </span>
            这台电脑上记住我
          </label>

          <div v-if="error" class="err">{{ error }}</div>

          <button class="bc-btn submit" type="submit" :disabled="loading">
            {{ loading ? '登录中…' : '登录' }} <span v-if="!loading">→</span>
          </button>

          <p class="bc-meta switch">
            还没有账号？<router-link class="bc-link" to="/register">去注册</router-link>
          </p>
        </form>
      </section>

      <section class="art" aria-hidden="true">
        <DoodleDesk />
      </section>
    </main>

    <footer class="auth-foot">
      <span>今天由 <span class="who">认真的小学生</span> 值日</span>
      <span>词库 12,226 · 服务正常 <span class="ok">✔</span></span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DoodleDesk from '../components/DoodleDesk.vue'
import { useAuthStore } from '../stores/auth'
import { errMsg } from '../api/http'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

const username = ref((route.query.username as string) || '')
const password = ref('')
const remember = ref(true)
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
    await auth.login(username.value, password.value)
    const redirect = route.query.redirect as string
    router.push(redirect || '/')
  } catch (e) {
    error.value = errMsg(e)
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.auth { min-height: 100vh; display: flex; flex-direction: column; padding: 0 40px; max-width: 1240px; margin: 0 auto; }

.auth-main {
  flex: 1;
  display: grid;
  grid-template-columns: 440px minmax(0, 1fr);
  gap: 64px;
  align-items: center;
  padding: 12px 0;
}

.hero-title { margin: 0; line-height: 1.05; }
.hero-title renzhen-write,
.under-wrap renzhen-write { display: block; line-height: 1.05; }
.under-wrap { display: inline-block; padding-bottom: 10px; }
/* 下划线用 viewBox 单位：440px 宽时放大 2.2 倍，1.1 ≈ 2.4px */
.under-wrap svg path { stroke-width: 1.1; }

.pane .bc-eyebrow { margin-bottom: 14px; }

.lead { color: var(--bc-ink-2); margin: 18px 0 30px; max-width: 34em; font-size: 15px; line-height: 1.8; }

/* 手绘复选框 */
.check { display: flex; align-items: center; gap: 10px; font-size: 13px; color: var(--bc-ink-2); cursor: pointer; margin: 4px 0 22px; width: max-content; }
.check-input { position: absolute; opacity: 0; width: 1px; height: 1px; }
.check-box { width: 18px; height: 18px; border: 1.5px solid var(--bc-ink-2); position: relative; flex: none; }
.check-box svg { position: absolute; inset: -4px; width: 24px; height: 24px; overflow: visible; }
.check-box svg path { fill: none; stroke: var(--bc-pen); stroke-width: 2.2; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; transition: stroke-dashoffset .22s ease; }
.check-input:checked + .check-box svg path { stroke-dashoffset: 0; }
.check-input:focus-visible + .check-box { outline: 2px solid var(--bc-pen); outline-offset: 2px; }

.err { margin-bottom: 16px; padding: 8px 12px; border-left: 2px solid var(--bc-pen); background: rgba(110, 42, 52, .06); color: var(--bc-pen); font-size: 13px; }

.submit { width: 240px; }
.switch { margin-top: 18px; }

.art { display: flex; justify-content: flex-end; }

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
  .auth-main { grid-template-columns: minmax(0, 1fr); gap: 24px; padding: 8px 0 16px; }
  .hero-title { font-size: 40px; }
  .art { display: none; }
  .submit { width: 100%; }
}
</style>
