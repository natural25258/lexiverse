package com.lexiverse.service;

import org.springframework.stereotype.Service;

/**
 * SM-2 简化实现。
 * quality 取值与语义：
 *   5 / 4 = 记得牢（文章里一眼认识）
 *   3     = 模糊（想了想才认出）
 *   0~2   = 忘了 / 认错
 */
@Service
public class Sm2Service {

    public static class ReviewResult {
        public double easiness;
        public int intervalDays;
        public int reps;
        public java.time.LocalDate nextReviewDate;
        /** 0新词 1学习中 2待巩固 3已掌握 */
        public int status;
    }

    public ReviewResult schedule(double easiness, int intervalDays, int reps, int quality) {
        if (quality < 0 || quality > 5) {
            throw new IllegalArgumentException("quality must be 0-5");
        }
        // 难度系数更新（原版公式）
        double q = quality;
        easiness = Math.max(1.3, Math.min(2.8,
                easiness + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))));

        int newInterval;
        int newReps;
        if (quality >= 4) {
            newReps = reps + 1;
            newInterval = (newReps == 1) ? 1 : (newReps == 2) ? 3
                    : Math.max(1, (int) Math.round(intervalDays * easiness));
        } else if (quality == 3) {
            newReps = Math.max(1, reps);
            newInterval = Math.max(1, (int) Math.round(intervalDays * 0.6));
        } else {
            newReps = 0;
            newInterval = 1;
        }

        int status;
        if (quality <= 2) {
            status = 2; // 待巩固
        } else if (newInterval >= 21 && newReps >= 4) {
            status = 3; // 已掌握：间隔3周以上且连续4次
        } else {
            status = 1; // 学习中
        }

        ReviewResult r = new ReviewResult();
        r.easiness = Math.round(easiness * 100) / 100.0;
        r.intervalDays = newInterval;
        r.reps = newReps;
        r.nextReviewDate = java.time.LocalDate.now().plusDays(newInterval);
        r.status = status;
        return r;
    }
}
