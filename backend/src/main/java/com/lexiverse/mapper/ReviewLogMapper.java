package com.lexiverse.mapper;

import com.lexiverse.entity.ReviewLog;
import org.apache.ibatis.annotations.*;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public interface ReviewLogMapper {

    @Insert("INSERT INTO review_log (user_id, word_id, article_id, quality, prev_interval, new_interval) " +
            "VALUES (#{userId}, #{wordId}, #{articleId}, #{quality}, #{prevInterval}, #{newInterval})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(ReviewLog log);

    @Select("SELECT COUNT(*) FROM review_log WHERE user_id = #{userId}")
    int countByUser(@Param("userId") Long userId);

    /** 近 N 天每日复习量趋势（看板折线，DD-一 2.9） */
    @Select("SELECT DATE(created_at) AS day, COUNT(*) AS cnt FROM review_log " +
            "WHERE user_id = #{userId} AND created_at >= #{since} " +
            "GROUP BY DATE(created_at) ORDER BY day")
    List<Map<String, Object>> countDaily(@Param("userId") Long userId,
                                         @Param("since") LocalDate since);
}
