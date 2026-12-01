<template>
  <div class="auth-wrap">
    <GlassCard class="auth-card" radius="26px">
      <div class="brand-row">
        <span class="dot"></span>
        <h1 class="brand">词境 LexiVerse</h1>
      </div>
      <p class="slogan">注册账号，开始语境记词</p>

      <form @submit.prevent="submit">
        <el-input v-model="username" placeholder="用户名（3~20 位字母数字下划线）" size="large"
          :disabled="loading" autocomplete="username" />
        <el-input v-model="nickname" placeholder="昵称（选填）" size="large" class="mt-16"
          :disabled="loading" />
        <el-input v-model="password" type="password" placeholder="密码（≥6 位）" size="large"
          show-password class="mt-16" :disabled="loading" autocomplete="new-password" />

        <p class="field-label">难度档<span>决定生成文章的默认难度</span></p>
        <el-radio-group v-model="difficulty" class="diff-group">
          <el-radio-button value="CET4">四级</el-radio-button>
          <el-radio-button value="CET6">六级</el-radio-button>
          <el-radio-button value="KAOYAN">考研</el-radio-button>
          <el-radio-button value="TOEFL">托福</el-radio-button>
        </el-radio-group>

        <div v-if="error" class="error-box">{{ error }}</div>

        <button class="btn-cta submit" type="submit" :disabled="loading">
          {{ loading ? '注册中…' : '注册' }}
        </button>
      </form>

      <p class="switch">
        已有账号？<router-link to="/login">去登录</router-link>
      </p>
    </GlassCard>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import GlassCard from '../components/GlassCard.vue'
import { authApi } from '../api'
import { errMsg } from '../api/http'

const router = useRouter()
const username = ref('')
const nickname = ref('')
const password = ref('')
const difficulty = ref('CET6')
const error = ref('')
const loading = ref(false)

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
.auth-wrap {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.auth-card {
  width: 100%;
  max-width: 432px;
  padding: 44px 40px 34px;
  animation: auth-in .5s var(--ease) both;
}
@keyframes auth-in {
  from { opacity: 0; transform: translateY(12px) scale(.99); }
  to   { opacity: 1; transform: none; }
}

.brand-row { display: flex; align-items: center; justify-content: center; gap: 8px; }
.dot {
  width: 8px; height: 8px; border-radius: 50%;
  background: var(--warm);
  animation: breathe 2.6s ease-in-out infinite;
}
@keyframes breathe {
  0%, 100% { transform: scale(1); opacity: .75; }
  50%      { transform: scale(1.5); opacity: 1; }
}
.brand {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: -.012em;
  color: var(--brand);
}
.slogan {
  text-align: center;
  color: var(--ink-3);
  margin: 10px 0 28px;
  font-size: 14px;
}

.field-label {
  margin: 22px 0 10px;
  font-size: 13px;
  color: var(--ink-2);
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.field-label span { font-size: 12px; color: var(--ink-3); }

.diff-group { display: flex; width: 100%; gap: 8px; }
:deep(.el-radio-button) { flex: 1; }
:deep(.el-radio-button__inner) {
  width: 100%;
  border: 1px solid var(--line-soft) !important;
  border-radius: 12px !important;
  background: var(--surface-soft);
  color: var(--ink-2);
  box-shadow: none !important;
  padding: 9px 0;
  font-size: 13px;
}
:deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  background: var(--brand);
  border-color: var(--brand) !important;
  color: #fff;
  font-weight: 600;
}

.submit {
  width: 100%;
  margin-top: 24px;
  padding: 13px;
  font-size: 16px;
}

.error-box {
  margin-top: 14px;
  padding: 9px 14px;
  border-radius: 12px;
  background: rgba(199, 81, 75, .08);
  color: var(--red-wrong);
  font-size: 13px;
  line-height: 1.5;
}

.switch {
  text-align: center;
  margin: 20px 0 0;
  font-size: 13px;
  color: var(--ink-3);
}
.switch a {
  color: var(--brand);
  text-decoration: none;
  font-weight: 600;
}
.switch a:hover { text-decoration: underline; }

@media (max-width: 480px) {
  .auth-card { padding: 34px 24px 26px; }
}
</style>
