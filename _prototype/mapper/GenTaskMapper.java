package com.lexiverse.mapper;

import com.lexiverse.entity.GenTask;
import org.apache.ibatis.annotations.*;

public interface GenTaskMapper {

    @Insert("INSERT INTO gen_task (user_id, word_ids, template_id, status) " +
            "VALUES (#{userId}, #{wordIds}, #{templateId}, 0)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(GenTask task);

    @Update("UPDATE gen_task SET status=#{status}, retry_count=#{retryCount} WHERE id=#{id}")
    int updateProgress(@Param("id") Long id, @Param("status") int status, @Param("retryCount") int retryCount);

    @Update("UPDATE gen_task SET status=2, hit_ratio=#{hitRatio}, article_id=#{articleId}, " +
            "prompt_tokens=#{promptTokens}, completion_tokens=#{completionTokens}, finished_at=NOW() " +
            "WHERE id=#{id}")
    int markSuccess(@Param("id") Long id, @Param("hitRatio") double hitRatio,
                    @Param("articleId") Long articleId, @Param("promptTokens") Integer promptTokens,
                    @Param("completionTokens") Integer completionTokens);

    @Update("UPDATE gen_task SET status=3, error_msg=#{errorMsg}, finished_at=NOW() WHERE id=#{id}")
    int markFailed(@Param("id") Long id, @Param("errorMsg") String errorMsg);

    @Select("SELECT * FROM gen_task WHERE id=#{id}")
    GenTask selectById(@Param("id") Long id);

    @Select("SELECT * FROM gen_task WHERE user_id=#{userId} ORDER BY created_at DESC LIMIT #{offset}, #{limit}")
    java.util.List<GenTask> selectPage(@Param("userId") Long userId,
                                       @Param("offset") int offset, @Param("limit") int limit);
}
