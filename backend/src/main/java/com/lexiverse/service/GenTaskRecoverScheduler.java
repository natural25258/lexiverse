package com.lexiverse.service;

import com.lexiverse.entity.GenTask;
import com.lexiverse.mapper.GenTaskMapper;
import com.lexiverse.mapper.UserMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * 孤儿任务回收（G5）：PENDING/RUNNING 超过 10 分钟视为进程崩溃残留，
 * 置 FAILED 并退还额度（G4）。
 *
 * 防双写：markFailedIfActive 仅在任务仍处 0/1 时生效；流水线 runAsync 启动时
 * 也会校验任务状态，被回收的任务不再执行。
 * 正常流水线 LLM 超时 120s << 10min，不会误伤。
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class GenTaskRecoverScheduler {

    private final GenTaskMapper genTaskMapper;
    private final UserMapper userMapper;

    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    public void recoverStaleTasks() {
        List<GenTask> stale = genTaskMapper.selectStale(LocalDateTime.now().minusMinutes(10));
        for (GenTask t : stale) {
            int updated = genTaskMapper.markFailedIfActive(t.getId(), "任务超时回收（进程重启或队列堆积）");
            if (updated == 1) {
                userMapper.refundQuota(t.getUserId(), LocalDate.now());
                log.warn("stale gen_task {} recovered, quota refunded to user {}", t.getId(), t.getUserId());
            }
        }
    }
}
