package com.lexiverse.mapper;

import com.lexiverse.entity.QuizAttempt;
import org.apache.ibatis.annotations.*;

import java.util.List;

public interface QuizAttemptMapper {

    @Insert("INSERT INTO quiz_attempt (user_id, article_id, mode, answers, score, duration_seconds) " +
            "VALUES (#{userId}, #{articleId}, #{mode}, #{answers}, #{score}, #{durationSeconds})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(QuizAttempt attempt);

    /** 最近一次交卷记录（文章详情 lastAttempt 字段、REVIEW 状态恢复判定） */
    @Select("SELECT * FROM quiz_attempt WHERE user_id = #{userId} AND article_id = #{articleId} " +
            "ORDER BY created_at DESC LIMIT 1")
    QuizAttempt selectLast(@Param("userId") Long userId, @Param("articleId") Long articleId);

    @Select("SELECT * FROM quiz_attempt WHERE user_id = #{userId} AND article_id = #{articleId} " +
            "ORDER BY created_at DESC")
    List<QuizAttempt> selectByArticle(@Param("userId") Long userId, @Param("articleId") Long articleId);

    @Select("SELECT COUNT(*) FROM quiz_attempt WHERE user_id = #{userId}")
    int countByUser(@Param("userId") Long userId);
}
