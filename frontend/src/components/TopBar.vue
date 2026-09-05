<template>
  <header class="topbar">
    <div class="topbar-inner">
      <span class="logo" @click="$router.push('/')">词境 LexiVerse</span>
      <span class="spacer"></span>
      <el-dropdown v-if="auth.isLoggedIn" @command="onCommand">
        <span class="user-chip clickable">
          {{ auth.nickname || auth.username }}
          <el-icon><ArrowDown /></el-icon>
        </span>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="/">仪表盘</el-dropdown-item>
            <el-dropdown-item command="/words">生词本</el-dropdown-item>
            <el-dropdown-item command="/generate">生成中心</el-dropdown-item>
            <el-dropdown-item command="/history">阅读记录</el-dropdown-item>
            <el-dropdown-item divided command="logout">登出</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </header>
</template>

<script setup lang="ts">
import { useRouter } from 'vue-router'
import { useAuthStore } from '../stores/auth'

const router = useRouter()
const auth = useAuthStore()

function onCommand(cmd: string) {
  if (cmd === 'logout') {
    auth.logout()
    router.push('/login')
  } else {
    router.push(cmd)
  }
}
</script>

<style scoped>
.user-chip {
  color: var(--text-secondary);
  font-size: 14px;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-radius: 10px;
  cursor: pointer;
}
.user-chip:hover { color: var(--text-primary); background: rgba(255,255,255,0.06); }
</style>
