<template>
  <svg class="doodle" viewBox="0 0 360 260" role="img" aria-label="一个小孩趴在桌前，一笔一划写单词">
    <!-- 桌面 -->
    <path class="ink" d="M30 210 C 110 207, 260 213, 340 209" />
    <path class="ink thin" style="opacity:.5" d="M30 218 C 110 215, 260 221, 340 217" />

    <!-- 纸 -->
    <path class="ink" style="fill:#fffefb;stroke-width:1.4" d="M58 208 L72 118 L228 122 L216 208 Z" />
    <path class="ink thin" style="opacity:.28" d="M84 138 H146" />
    <text x="84" y="174" class="word">{{ word }}</text>
    <g class="bc-red-write"><path class="red" pathLength="1" d="M86 184 C 112 180, 148 190, 178 182" /></g>
    <path class="red bc-tick" pathLength="1" d="M186 152 L194 162 L208 140" />
    <path class="ink thin" style="opacity:.2" d="M86 196 H156 M86 203 H132" />

    <!-- 小芽 -->
    <g class="bc-sprout">
      <path class="ink thin" d="M306 208 L310 192 L326 192 L330 208 Z" />
      <path class="ink thin" d="M318 192 L318 176" />
      <path class="ink thin" d="M318 186 C 313 185, 309 180, 309 174 C 314 176, 318 181, 318 186" />
      <path class="ink thin" d="M318 182 C 322 180, 326 175, 326 169 C 321 170, 318 175, 318 182" />
    </g>

    <!-- 小孩 -->
    <g class="bc-kid">
      <path class="ink" d="M216 214 C 218 190, 230 174, 248 172 C 266 174, 278 190, 280 214" />
      <path class="ink thin" d="M246 172 L247 160" />

      <g class="bc-kid-head">
        <circle class="ink" cx="250" cy="144" r="17" />
        <path class="ink hair" d="M234 138 C 233 122, 243 114, 253 115 C 263 116, 268 125, 267 136" />
        <path class="ink thin" d="M267 136 C 270 131, 270 126, 268 122" />
        <g class="bc-kid-eye">
          <circle cx="243" cy="142" r="1.8" style="fill:var(--bc-ink)" />
          <circle cx="255" cy="142" r="1.8" style="fill:var(--bc-ink)" />
        </g>
        <path class="ink thin" d="M243 151 C 246 154, 254 154, 257 151" />
      </g>

      <g class="bc-kid-hand">
        <path class="ink bc-kid-arm" d="M262 182 C 246 190, 226 188, 212 180" />
        <circle class="ink thin" cx="210" cy="180" r="2.6" />
        <path d="M208 179 L188 187" style="stroke:var(--bc-ink);stroke-width:3.2;stroke-linecap:round" />
        <path d="M188 187 L182 190" style="stroke:var(--bc-pen);stroke-width:3.2;stroke-linecap:round" />
      </g>
    </g>

    <!-- 气泡 -->
    <g class="bc-bubble">
      <path class="ink" style="stroke-width:1.3" d="M156 30 C 156 22, 162 18, 174 18 H306 C 318 18, 324 24, 324 34 L324 60 C 324 70, 318 76, 306 76 H282 L258 120 L268 76 H174 C 162 76, 156 70, 156 60 Z" />
      <text class="bubble" x="172" y="52">{{ bubble }}</text>
    </g>
  </svg>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  word?: string
  bubble?: string
}>(), {
  word: 'resilience',
  bubble: '第 3 遍就记住了',
})
</script>

<style scoped>
.doodle { position: relative; width: min(100%, 560px); height: auto; overflow: visible; }
.ink {
  fill: none;
  stroke: var(--bc-ink);
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.thin { stroke-width: 1.25; }
.red {
  fill: none;
  stroke: var(--bc-pen);
  stroke-width: 2.2;
  stroke-linecap: round;
}
.word {
  font-family: 'Inter', 'PingFang SC', system-ui, sans-serif;
  font-size: 19px;
  fill: var(--bc-ink);
}
.bubble {
  font-family: var(--bc-display);
  font-size: 16px;
  fill: var(--bc-ink);
}
</style>
