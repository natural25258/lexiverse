package com.lexiverse.util;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Stemmer 的回归测试。
 *
 * 用例 H1–H6 直接来自 Stemmer.java 注释里作者已经写好的对照表——
 * 那些规则当初只是"设计时想清楚了"，从来没有被机器验证过。
 */
class StemmerTest {

    // ---------- H1–H6：原始设计文档里的六个用例 ----------

    @Test
    @DisplayName("H1 advocate / advocated 应命中（前缀容错）")
    void h1_advocate_vs_advocated() {
        assertThat(Stemmer.matches("advocate", "advocated")).isTrue();
    }

    @Test
    @DisplayName("H2 study / studies 应命中（ies→y）")
    void h2_study_vs_studies() {
        assertThat(Stemmer.matches("study", "studies")).isTrue();
    }

    @Test
    @DisplayName("H3 deteriorate / deterioration 不命中（tion 不还原，已知限制）")
    void h3_deteriorate_vs_deterioration() {
        assertThat(Stemmer.matches("deteriorate", "deterioration")).isFalse();
    }

    @Test
    @DisplayName("H4 resilience / resilient 不命中（已知限制）")
    void h4_resilience_vs_resilient() {
        assertThat(Stemmer.matches("resilience", "resilient")).isFalse();
    }

    @Test
    @DisplayName("H5 less / careless 不命中（ss 不剥）")
    void h5_less_vs_careless() {
        assertThat(Stemmer.matches("less", "careless")).isFalse();
    }

    @Test
    @DisplayName("H6 run / running 应命中（ing 剥除 + 双写辅音修复）")
    void h6_run_vs_running() {
        assertThat(Stemmer.matches("run", "running")).isTrue();
    }

    @Test
    @DisplayName("H7 undermine / under 不命中（纯前缀不是同一词，实测出现过 [[Under]] 误标）")
    void h7_undermine_vs_under() {
        assertThat(Stemmer.matches("undermine", "Under")).isFalse();
        assertThat(Stemmer.findOccurrences("Under such conditions, it may undermine trust.", "undermine"))
                .containsExactly("undermine");
    }

    // ---------- 词干还原本身 ----------

    @Test
    @DisplayName("各类后缀还原结果")
    void stemRules() {
        assertThat(Stemmer.stem("studies")).isEqualTo("study");
        assertThat(Stemmer.stem("boxes")).isEqualTo("box");
        assertThat(Stemmer.stem("advocates")).isEqualTo("advocate");
        assertThat(Stemmer.stem("running")).isEqualTo("run");
        assertThat(Stemmer.stem("advocated")).isEqualTo("advocat");
        assertThat(Stemmer.stem("ADVOCATE")).isEqualTo("advocate");
    }

    @Test
    @DisplayName("短词不该被误剥")
    void shortWordsStayIntact() {
        assertThat(Stemmer.stem("is")).isEqualTo("is");
        assertThat(Stemmer.stem("as")).isEqualTo("as");
        assertThat(Stemmer.stem("gas")).isEqualTo("ga"); // 已知边界：3 字母 + s 会被剥
    }

    // ---------- 误命中防护 ----------

    @Test
    @DisplayName("cat / catastrophe 不应误命中（短词不参与前缀匹配）")
    void catDoesNotMatchCatastrophe() {
        assertThat(Stemmer.matches("cat", "catastrophe")).isFalse();
    }

    @Test
    @DisplayName("大小写不影响判定")
    void caseInsensitive() {
        assertThat(Stemmer.matches("Run", "RUNNING")).isTrue();
    }

    @Test
    @DisplayName("完全相同的词应命中")
    void exactMatch() {
        assertThat(Stemmer.matches("apple", "apple")).isTrue();
    }

    // ---------- 全文扫描 ----------

    @Test
    @DisplayName("findOccurrences 返回全部词形，且保留原文大小写")
    void findOccurrences() {
        String passage = "They advocate change. She advocated for it. Advocacy is different.";

        List<String> hits = Stemmer.findOccurrences(passage, "advocate");

        assertThat(hits).containsExactly("advocate", "advocated");
    }

    @Test
    @DisplayName("findOccurrences 找不到时返回空列表")
    void findOccurrencesEmpty() {
        assertThat(Stemmer.findOccurrences("nothing here", "advocate")).isEmpty();
    }
}
