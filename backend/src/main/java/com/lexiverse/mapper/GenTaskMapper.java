package com.lexiverse.mapper;

import com.lexiverse.entity.GenTask;
import org.apache.ibatis.annotations.*;

import java.time.LocalDateTime;
import java.util.List;

public interface GenTaskMapper {

    @Insert("INSERT INTO gen_task (user_id, gen_type, word_ids, explore_config, template_id, status) " +
            "VALUES (#{userId}, #{genType}, #{wordIds}, #{exploreConfig}, #{templateId}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(GenTask task);

    @Select("SELECT * FROM gen_task WHERE user_id = #{userId} AND status IN (0,1) " +
            "ORDER BY created_at DESC LIMIT 1")
    GenTask selectRunningByUser(@Param("userId") Long userId);

    @Select("SELECT * FROM gen_task WHERE id = #{id}")
    GenTask selectById(@Param("id") Long id);

    @Update("UPDATE gen_task SET status = #{status}, retry_count = #{retryCount} WHERE id = #{id}")
    int updateProgress(@Param("id") Long id, @Param("status") int status, @Param("retryCount") int retryCount);

    /** 流水线取到 DB 模板后回填 template_id */
    @Update("UPDATE gen_task SET template_id = #{templateId} WHERE id = #{id}")
    int updateTemplate(@Param("id") Long id, @Param("templateId") Long templateId);

    /** 孤儿回收专用：仅当仍处 PENDING/RUNNING 时置 FAILED，防与流水线并发双写 */
    @Update("UPDATE gen_task SET status = 3, error_msg = #{errorMsg}, finished_at = NOW() " +
            "WHERE id = #{id} AND status IN (0, 1)")
    int markFailedIfActive(@Param("id") Long id, @Param("errorMsg") String errorMsg);

    @Update("UPDATE gen_task SET status = 2, hit_ratio = #{hitRatio}, article_id = #{articleId}, " +
            "prompt_tokens = #{promptTokens}, completion_tokens = #{completionTokens}, " +
            "finished_at = NOW() WHERE id = #{id}")
    int markSuccess(@Param("id") Long id, @Param("hitRatio") double hitRatio,
                    @Param("articleId") Long articleId, @Param("promptTokens") Integer promptTokens,
                    @Param("completionTokens") Integer completionTokens);

    @Update("UPDATE gen_task SET status = 3, error_msg = #{errorMsg}, finished_at = NOW() WHERE id = #{id}")
    int markFailed(@Param("id") Long id, @Param("errorMsg") String errorMsg);

    /** 孤儿任务回收（G5）：PENDING/RUNNING 超时 */
    @Select("SELECT * FROM gen_task WHERE status IN (0,1) AND created_at < #{cutoff}")
    List<GenTask> selectStale(@Param("cutoff") LocalDateTime cutoff);

    @Select("SELECT * FROM gen_task WHERE user_id = #{userId} " +
            "ORDER BY created_at DESC LIMIT #{offset}, #{limit}")
    List<GenTask> selectPage(@Param("userId") Long userId,
                             @Param("offset") int offset, @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM gen_task WHERE user_id = #{userId}")
    int countByUser(@Param("userId") Long userId);

    /** 近 N 天探索任务配置（DD-三 E3：排除近期已抽词） */
    @Select("SELECT explore_config FROM gen_task WHERE user_id = #{userId} " +
            "AND gen_type = 'EXPLORE' AND created_at > #{since}")
    List<String> selectRecentExploreConfigs(@Param("userId") Long userId,
                                            @Param("since") LocalDateTime since);
}
