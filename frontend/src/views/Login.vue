<template>
  <div class="auth-wrap">
    <GlassCard class="auth-card" radius="24px">
      <h1 class="brand">词境 LexiVerse</h1>
      <p class="slogan">把生词放进你的语境里</p>

      <el-form @submit.prevent="submit">
        <el-input v-model="username" placeholder="用户名（3~20 位字母数字下划线）" size="large"
          :disabled="loading" autocomplete="username" />
        <el-input v-model="password" type="password" placeholder="密码（≥6 位）" size="large"
          show-password class="mt-16" :disabled="loading" autocomplete="current-password"
          @keyup.enter="submit" />
        <p v-if="error" class="error">{{ error }}</p>
        <button class="btn-cta submit" :disabled="loading" @click="submit">
          {{ loading ? '登录中…' : '登录' }}
        </button>
      </el-form>

      <p class="sub-text switch">
        没有账号？
        <router-link to="/register">去注册</router-link>
      </p>
    </GlassCard>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import GlassCard from '../components/GlassCard.vue'
import { useAuthStore } from '../stores/auth'
import { errMsg } from '../api/http'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

const username = ref('')
const password = ref('')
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
    await auth.login(username.value, password.value)
    // L1：登录成功回跳原页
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
.auth-wrap {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}
.auth-card {
  width: 100%;
  max-width: 400px;
  padding: 40px 36px 32px;
}
.brand {
  margin: 0;
  font-size: 28px;
  font-weight: 700;
  text-align: center;
  background: linear-gradient(135deg, #22D3EE, #3B82F6);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}
.slogan {
  text-align: center;
  color: var(--text-secondary);
  margin: 8px 0 28px;
  font-size: 14px;
}
.submit { width: 100%; margin-top: 20px; padding: 12px; font-size: 16px; }
.error { color: var(--red-wrong); font-size: 13px; margin: 10px 0 0; }
.switch { text-align: center; margin: 18px 0 0; }
.switch a { color: #67E8F9; text-decoration: none; }
</style>
