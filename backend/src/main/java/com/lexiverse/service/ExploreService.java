package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import com.lexiverse.entity.GenTask;
import com.lexiverse.entity.SyllabusWord;
import com.lexiverse.entity.User;
import com.lexiverse.mapper.GenTaskMapper;
import com.lexiverse.mapper.SyllabusWordMapper;
import com.lexiverse.mapper.UserMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.*;

/**
 * 探索模式抽词（DD-三 3）+ 自定义词库取词不足四级降级（DD-四 9.1 R-3）。
 *
 * 流程：
 * 1. 池 S = 自定义词库（CUSTOM）或内置词库该档全集
 * 2. 排除集 E = 已收录词（含软删，SQL 子查询，同时覆盖 status=3 已掌握）
 *            ∪ 近 30 天探索已抽词（gen_task.explore_config 递归汇总）
 * 3. |C| < count → 放宽：只排除"已收录"重抽
 * 4. CUSTOM 池不足 → R-3 四级降级：
 *    ≥15 正常 / 15>n≥5 从用户难度档内置词库补足差额（标记 supplemented）/ <5 报错
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ExploreService {

    private final SyllabusWordMapper syllabusWordMapper;
    private final GenTaskMapper genTaskMapper;
    private final UserMapper userMapper;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public static class DrawResult {
        public List<SyllabusWord> words = new ArrayList<>();
        /** 内置词库补足的词数（R-3 降档 toast 用），0 = 未补足 */
        public int supplemented;
        /** 补足来源档位 */
        public String supplementFrom;
    }

    private static final Set<String> BUILTIN = Set.of("CET4", "CET6", "KAOYAN", "TOEFL");

    public DrawResult draw(Long userId, String difficulty, int count) {
        if (!BUILTIN.contains(difficulty) && !"CUSTOM".equals(difficulty)) {
            throw new BizException(ErrorCode.BAD_PARAM, "难度档不合法");
        }
        if (count < 15 || count > 20) {
            throw new BizException(ErrorCode.BAD_PARAM, "抽词数须在 15~20 之间");
        }

        if ("CUSTOM".equals(difficulty)) {
            return drawFromCustom(userId, count);
        }
        return drawFromBuiltin(userId, difficulty, count);
    }

    /** 内置档：排除已收录 ∪ 近30天已抽 → 不足则放宽只排除已收录 */
    private DrawResult drawFromBuiltin(Long userId, String difficulty, int count) {
        if (syllabusWordMapper.countBuiltin(difficulty) == 0) {
            throw new BizException(ErrorCode.BAD_PARAM,
                    "内置词库尚未就绪（" + difficulty + "），请联系管理员或稍后再试");
        }
        Set<String> recent = recentExploredWords(userId);
        List<SyllabusWord> pool = syllabusWordMapper.selectRandom(
                userId, difficulty, count, new ArrayList<>(recent), true, false);
        if (pool.size() < count) {
            // 第 4 步放宽：仅排除已收录（近30天词池不足时不卡流程）
            pool = syllabusWordMapper.selectRandom(userId, difficulty, count, null, false, false);
        }
        if (pool.size() < 3) {
            throw new BizException(ErrorCode.BAD_PARAM, "词库词量不足，请更换难度档");
        }
        DrawResult r = new DrawResult();
        r.words = pool;
        return r;
    }

    /** CUSTOM：R-3 四级降级 */
    private DrawResult drawFromCustom(Long userId, int count) {
        int customTotal = syllabusWordMapper.countCustom(userId);
        if (customTotal == 0) {
            throw new BizException(ErrorCode.BAD_PARAM, "尚未上传自定义词库，请先在探索模式中上传");
        }
        Set<String> recent = recentExploredWords(userId);
        List<SyllabusWord> pool = syllabusWordMapper.selectRandom(
                userId, "CUSTOM", count, new ArrayList<>(recent), true, true);

        DrawResult r = new DrawResult();
        if (pool.size() >= 15) {
            r.words = pool;                                   // ① ≥15：正常
            return r;
        }
        if (pool.size() >= 5) {
            // ② 15 > n ≥ 5：放宽近30天排除仍不足则降档，从用户难度档内置词库补足差额
            if (pool.size() < count) {
                pool = syllabusWordMapper.selectRandom(userId, "CUSTOM", count, null, false, true);
            }
            int deficit = count - pool.size();
            if (deficit > 0) {
                String fallbackDiff = userDifficulty(userId);
                List<SyllabusWord> patched = new ArrayList<>(pool);
                // 补足词也排除已收录 + 避免与已抽词重复
                Set<String> taken = new HashSet<>();
                pool.forEach(w -> taken.add(w.getWordText()));
                List<SyllabusWord> extra = syllabusWordMapper.selectRandom(
                        userId, fallbackDiff, deficit + taken.size(), null, false, false);
                for (SyllabusWord w : extra) {
                    if (patched.size() >= count) break;
                    if (taken.add(w.getWordText())) {
                        patched.add(w);
                    }
                }
                r.words = patched;
                r.supplemented = patched.size() - pool.size();
                r.supplementFrom = fallbackDiff;
            } else {
                r.words = pool;
            }
            return r;
        }
        // ③ < 5：报错引导
        throw new BizException(ErrorCode.BAD_PARAM,
                "自定义词库可用词量不足（去重排除后不足 5 词），请补充词库或换难度档");
    }

    private String userDifficulty(Long userId) {
        User user = userMapper.selectById(userId);
        String d = user == null ? null : user.getDifficulty();
        return (d == null || "CUSTOM".equals(d)) ? "CET6" : d;
    }

    /** 近 30 天探索任务已抽词汇总（gen_task.explore_config.words 递归） */
    private Set<String> recentExploredWords(Long userId) {
        Set<String> words = new HashSet<>();
        try {
            List<String> configs = genTaskMapper.selectRecentExploreConfigs(
                    userId, LocalDateTime.now().minusDays(30));
            for (String cfg : configs) {
                var node = objectMapper.readTree(cfg).path("words");
                if (node.isArray()) {
                    node.forEach(n -> {
                        String w = n.asText(null);
                        if (w != null) words.add(w.toLowerCase());
                    });
                }
            }
        } catch (Exception e) {
            log.warn("parse recent explore configs failed: {}", e.getMessage());  // 解析失败不阻断抽词
        }
        return words;
    }
}
