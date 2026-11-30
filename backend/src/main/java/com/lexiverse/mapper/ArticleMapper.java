package com.lexiverse.mapper;

import com.lexiverse.entity.Article;
import org.apache.ibatis.annotations.*;

import java.util.List;

public interface ArticleMapper {

    @Insert("INSERT INTO article (user_id, title, content, translation, word_count, difficulty, " +
            "question_count, source) VALUES (#{userId}, #{title}, #{content}, #{translation}, #{wordCount}, " +
            "#{difficulty}, #{questionCount}, #{source})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Article article);

    @Select("SELECT * FROM article WHERE id = #{id} AND user_id = #{userId} AND deleted = 0")
    Article selectById(@Param("id") Long id, @Param("userId") Long userId);

    /** 阅读记录近5篇（D-历史） */
    @Select("SELECT * FROM article WHERE user_id = #{userId} AND deleted = 0 " +
            "ORDER BY created_at DESC LIMIT #{limit}")
    List<Article> selectRecent(@Param("userId") Long userId, @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM article WHERE user_id = #{userId} AND deleted = 0")
    int countByUser(@Param("userId") Long userId);

    @Select("SELECT id, user_id, title, word_count, difficulty, question_count, source, status, " +
            "deleted, created_at FROM article WHERE user_id = #{userId} AND deleted = 0 " +
            "ORDER BY created_at DESC LIMIT #{offset}, #{limit}")
    List<Article> selectPage(@Param("userId") Long userId,
                             @Param("offset") int offset, @Param("limit") int limit);

    @Update("UPDATE article SET deleted = 1 WHERE id = #{id} AND user_id = #{userId} AND deleted = 0")
    int softDelete(@Param("id") Long id, @Param("userId") Long userId);
}
