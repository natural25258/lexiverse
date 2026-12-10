package com.lexiverse.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.GenTask;
import com.lexiverse.entity.User;
import com.lexiverse.entity.Word;
import com.lexiverse.mapper.GenTaskMapper;
import com.lexiverse.mapper.UserMapper;
import com.lexiverse.mapper.WordMapper;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

/**
 * 生成入口（DD-一 2.5）：校验 → 抽词 → 扣额度 → 建任务 → 触发异步流水线。
 *
 * 顺序（额度只在一切就绪后扣减，抽词/参数错误不消耗额度）：
 *   1. 参数校验（纯内存，不碰库）
 *   2. 无进行中任务（40302）
 *   3. 组装目标词（选词模式查库校验归属；探索模式抽词，可抛"词库不足"）
 *   4. 扣额度（B3 乐观锁，0 行 → 40301）
 *   5. 建 gen_task + 异步流水线（B6 显式传 userId）
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class GenerateService {

    private final GenTaskMapper genTaskMapper;
    private final WordMapper wordMapper;
    private final UserMapper userMapper;
    private final ExploreService exploreService;
    private final GeneratePipeline generatePipeline;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${lexiverse.generate.explore-count-default:18}")
    private int exploreCountDefault;

    @Value("${lexiverse.quota.daily:20}")
    private int quotaDaily;

    private static final int MAX_WORDS = 20;
    private static final int MIN_WORDS = 3;

    @Data
    public static class GenRequest {
        /** 模式A：选词生成，3~20 个词 id */
        private List<Long> wordIds;
        /** 模式B：探索生成 */
        private Boolean explore;
        private String difficulty;
        private Integer count;
    }

    public Map<String, Object> start(Long userId, GenRequest req) {
        if (req == null || (req.getWordIds() == null && !Boolean.TRUE.equals(req.getExplore()))) {
            throw new BizException(ErrorCode.BAD_PARAM, "请选择生词或使用探索模式");
        }

        // 1. 进行中任务（40302，DD-一 校验顺序第一道 DB 检查）
        if (genTaskMapper.selectRunningByUser(userId) != null) {
            throw new BizException(ErrorCode.TASK_RUNNING);
        }

        List<GeneratePipeline.TargetWord> targets;
        String genType;
        String wordIdsJson = null;
        String exploreConfig = null;
        int supplemented = 0;
        String supplementFrom = null;

        if (Boolean.TRUE.equals(req.getExplore())) {
            // ---- 模式B：探索 ----
            String difficulty = req.getDifficulty();
            if (difficulty == null || difficulty.isBlank()) {
                throw new BizException(ErrorCode.BAD_PARAM, "请选择难度档");
            }
            int count = req.getCount() != null ? req.getCount() : exploreCountDefault;
            ExploreService.DrawResult draw = exploreService.draw(userId, difficulty, count);
            targets = draw.words.stream()
                    .map(w -> new GeneratePipeline.TargetWord(
                            w.getWordText(), w.getDefinition(), null))   // 随机词不进生词本
                    .collect(Collectors.toList());
            genType = "EXPLORE";
            Map<String, Object> cfg = new LinkedHashMap<>();
            cfg.put("difficulty", difficulty);
            cfg.put("words", draw.words.stream().map(w -> w.getWordText().toLowerCase()).toList());
            if (draw.supplemented > 0) {          // R-3 降档信息随响应 toast
                cfg.put("supplemented", draw.supplemented);
                cfg.put("supplementFrom", draw.supplementFrom);
                supplemented = draw.supplemented;
                supplementFrom = draw.supplementFrom;
            }
            try {
                exploreConfig = objectMapper.writeValueAsString(cfg);
            } catch (Exception e) {
                throw new BizException(ErrorCode.INTERNAL, "任务配置序列化失败");
            }
        } else {
            // ---- 模式A：选词 ----
            List<Long> ids = req.getWordIds().stream().distinct().toList();
            if (ids.size() < MIN_WORDS || ids.size() > MAX_WORDS) {
                throw new BizException(ErrorCode.BAD_PARAM,
                        "选词数量须在 " + MIN_WORDS + "~" + MAX_WORDS + " 之间");
            }
            List<Word> words = wordMapper.selectByIds(userId, ids);
            if (words.size() != ids.size()) {
                throw new BizException(ErrorCode.BAD_PARAM, "包含无效或已删除的生词");
            }
            // 待复习词在前（DD-三 5.2）
            LocalDate today = LocalDate.now();
            words.sort(Comparator
                    .comparing((Word w) -> w.getNextReviewDate() == null
                            || w.getNextReviewDate().isAfter(today))
                    .thenComparing(Word::getNextReviewDate,
                            Comparator.nullsLast(Comparator.naturalOrder())));
            targets = words.stream()
                    .map(w -> new GeneratePipeline.TargetWord(w.getText(), w.getDefinition(), w.getId()))
                    .collect(Collectors.toList());
            genType = "SHORTLIST";
            try {
                wordIdsJson = objectMapper.writeValueAsString(ids);
            } catch (Exception e) {
                throw new BizException(ErrorCode.INTERNAL, "任务配置序列化失败");
            }
        }

        // 2. 扣额度（B3 乐观锁；quota_date 跨天自动重置）
        int quota = quotaLimit();
        int consumed = userMapper.tryConsumeQuota(userId, LocalDate.now(), quota);
        if (consumed == 0) {
            throw new BizException(ErrorCode.QUOTA_EXCEEDED);
        }
        final Long[] taskIdHolder = new Long[1];

        // 3. 建任务并触发流水线。
        // 额度已扣：此后任何异常（含 insert 截断/序列化等）都必须退款，
        // 否则白扣（验收实测发现：explore_config 超长 50001 时未退款）
        try {
            GenTask task = new GenTask();
            task.setUserId(userId);
            task.setGenType(genType);
            task.setWordIds(wordIdsJson);
            task.setExploreConfig(exploreConfig);
            genTaskMapper.insert(task);

            String difficulty = resolveDifficulty(userId, req);
            generatePipeline.runAsync(task.getId(), userId, targets, difficulty);
            taskIdHolder[0] = task.getId();
        } catch (Exception e) {
            userMapper.refundQuota(userId, LocalDate.now());
            log.error("generate start failed after quota consumed, refunded. user={}", userId, e);
            throw e instanceof BizException be ? be : new BizException(ErrorCode.INTERNAL, "任务创建失败，额度已退回");
        }

        Map<String, Object> data = new LinkedHashMap<>();
        data.put("taskId", taskIdHolder[0]);
        // 前端在等待页把目标词逐词写出来，避免盯着进度条干等
        data.put("words", targets.stream().map(GeneratePipeline.TargetWord::text).toList());
        if (supplemented > 0) {
            data.put("supplemented", supplemented);
            data.put("supplementFrom", supplementFrom);
        }
        return data;
    }

    /** B5 稳定快照：单行读取，无中间态撕裂 */
    public Map<String, Object> status(Long userId, Long taskId) {
        GenTask t = requireOwnedTask(userId, taskId);
        Map<String, Object> data = new LinkedHashMap<>();
        data.put("status", statusText(t.getStatus()));
        data.put("articleId", t.getArticleId());
        data.put("hitRatio", t.getHitRatio());
        if (t.getStatus() == 3) {
            data.put("errorMsg", t.getErrorMsg());
        }
        return data;
    }

    public Map<String, Object> tasks(Long userId, int page, int size) {
        int p = Math.max(1, page);
        int s = Math.min(Math.max(1, size), 50);
        List<GenTask> list = genTaskMapper.selectPage(userId, (p - 1) * s, s);
        List<Map<String, Object>> rows = list.stream().map(t -> {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("taskId", t.getId());
            m.put("genType", t.getGenType());
            m.put("status", statusText(t.getStatus()));
            m.put("articleId", t.getArticleId());
            m.put("hitRatio", t.getHitRatio());
            m.put("createdAt", t.getCreatedAt());
            return m;
        }).collect(Collectors.toList());
        return Map.of("list", rows, "page", p, "size", s);
    }

    private GenTask requireOwnedTask(Long userId, Long taskId) {
        GenTask t = genTaskMapper.selectById(taskId);
        if (t == null || !t.getUserId().equals(userId)) {
            throw new BizException(ErrorCode.NOT_FOUND, "任务不存在");
        }
        return t;
    }

    private String resolveDifficulty(Long userId, GenRequest req) {
        if (Boolean.TRUE.equals(req.getExplore()) && req.getDifficulty() != null) {
            return req.getDifficulty();
        }
        User user = userMapper.selectById(userId);
        return user != null && user.getDifficulty() != null ? user.getDifficulty() : "CET6";
    }

    private int quotaLimit() {
        return quotaDaily;   // 单源：application.yml lexiverse.quota.daily
    }

    private String statusText(Integer s) {
        return switch (s == null ? 0 : s) {
            case 0 -> "PENDING";
            case 1 -> "RUNNING";
            case 2 -> "SUCCESS";
            default -> "FAILED";
        };
    }
}
