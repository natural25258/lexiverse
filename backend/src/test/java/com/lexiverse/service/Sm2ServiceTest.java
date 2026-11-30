package com.lexiverse.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * SM-2 调度算法的回归测试。
 *
 * 这是整个产品的地基：算错一天，用户的复习计划就乱了，
 * 而且错误会随着时间被放大（间隔是按上一次间隔乘出来的）。
 */
class Sm2ServiceTest {

    private final Sm2Service sm2 = new Sm2Service();

    private static final double EPS = 1e-9;

    // ---------- 正常路径：quality >= 4（记得牢） ----------

    @Test
    @DisplayName("第一次记住：间隔 1 天，reps=1，状态=学习中")
    void firstSuccess() {
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 0, 0, 5);

        assertThat(r.intervalDays).isEqualTo(1);
        assertThat(r.reps).isEqualTo(1);
        assertThat(r.status).isEqualTo(1);
        assertThat(r.easiness).isCloseTo(2.6, org.assertj.core.data.Offset.offset(EPS));
        assertThat(r.nextReviewDate).isEqualTo(LocalDate.now().plusDays(1));
    }

    @Test
    @DisplayName("第二次记住：间隔固定 3 天，reps=2")
    void secondSuccess() {
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 1, 1, 5);

        assertThat(r.intervalDays).isEqualTo(3);
        assertThat(r.reps).isEqualTo(2);
    }

    @Test
    @DisplayName("第三次起：间隔 = 上次间隔 × easiness")
    void thirdSuccessMultiplies() {
        // easiness 2.5 -> 2.6；round(3 * 2.6) = 8
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 3, 2, 5);

        assertThat(r.intervalDays).isEqualTo(8);
        assertThat(r.reps).isEqualTo(3);
    }

    // ---------- quality == 3（模糊） ----------

    @Test
    @DisplayName("模糊：间隔打 6 折，reps 不增加")
    void fuzzyShortensInterval() {
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 10, 3, 3);

        assertThat(r.intervalDays).isEqualTo(6);
        assertThat(r.reps).isEqualTo(3);
        assertThat(r.status).isEqualTo(1);
    }

    @Test
    @DisplayName("模糊：间隔最短 1 天，不会归零")
    void fuzzyNeverZero() {
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 1, 1, 3);

        assertThat(r.intervalDays).isEqualTo(1);
    }

    // ---------- quality <= 2（忘了） ----------

    @Test
    @DisplayName("忘了：reps 归零，间隔回到 1 天，状态=待巩固")
    void forgottenResets() {
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 30, 8, 1);

        assertThat(r.reps).isZero();
        assertThat(r.intervalDays).isEqualTo(1);
        assertThat(r.status).isEqualTo(2);
        assertThat(r.nextReviewDate).isEqualTo(LocalDate.now().plusDays(1));
    }

    // ---------- easiness 边界 ----------

    @Test
    @DisplayName("easiness 下限 1.3：连续答错不会击穿")
    void easinessFloor() {
        Sm2Service.ReviewResult r = sm2.schedule(1.3, 0, 0, 0);

        assertThat(r.easiness).isCloseTo(1.3, org.assertj.core.data.Offset.offset(EPS));
    }

    @Test
    @DisplayName("easiness 上限 2.8：连续答对不会无限膨胀")
    void easinessCeiling() {
        Sm2Service.ReviewResult r = sm2.schedule(2.8, 0, 0, 5);

        assertThat(r.easiness).isCloseTo(2.8, org.assertj.core.data.Offset.offset(EPS));
    }

    // ---------- 掌握判定 ----------

    @Test
    @DisplayName("间隔 ≥21 天且连续 ≥4 次 → 已掌握")
    void mastered() {
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 21, 4, 5);

        assertThat(r.status).isEqualTo(3);
    }

    @Test
    @DisplayName("间隔够了但次数不够 → 仍是学习中")
    void intervalEnoughButRepsNot() {
        Sm2Service.ReviewResult r = sm2.schedule(2.5, 21, 2, 5);

        assertThat(r.status).isEqualTo(1);
    }

    // ---------- 非法输入 ----------

    @Test
    @DisplayName("quality 超出 0–5 应抛异常")
    void invalidQuality() {
        assertThatThrownBy(() -> sm2.schedule(2.5, 0, 0, 6))
                .isInstanceOf(IllegalArgumentException.class);

        assertThatThrownBy(() -> sm2.schedule(2.5, 0, 0, -1))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("连续复习的间隔必须单调递增（答对的前提下）")
    void intervalsMonotonic() {
        double e = 2.5;
        int interval = 0;
        int reps = 0;

        int prev = 0;
        for (int i = 0; i < 6; i++) {
            Sm2Service.ReviewResult r = sm2.schedule(e, interval, reps, 5);
            e = r.easiness;
            interval = r.intervalDays;
            reps = r.reps;

            assertThat(interval).isGreaterThanOrEqualTo(prev);
            prev = interval;
        }

        assertThat(interval).isGreaterThan(21); // 六次之后应该进入长期记忆区间
    }
}
