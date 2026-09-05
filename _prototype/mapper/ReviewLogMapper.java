package com.lexiverse.mapper;

import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;

public interface ReviewLogMapper {

    @org.apache.ibatis.annotations.Select("SELECT COUNT(*) FROM review_log WHERE user_id=#{userId}")
    int countByUser(@Param("userId") Long userId);

    @Insert("INSERT INTO review_log (user_id, word_id, article_id, quality, prev_interval, new_interval) " +
            "VALUES (#{userId}, #{wordId}, #{articleId}, #{quality}, #{prevInterval}, #{newInterval})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(@Param("userId") Long userId, @Param("wordId") Long wordId,
               @Param("articleId") Long articleId, @Param("quality") int quality,
               @Param("prevInterval") Integer prevInterval, @Param("newInterval") Integer newInterval);
}
