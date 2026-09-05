package com.lexiverse.mapper;

import com.lexiverse.entity.Article;
import org.apache.ibatis.annotations.*;

public interface ArticleMapper {

    @Insert("INSERT INTO article (user_id, title, content, word_count, difficulty, status) " +
            "VALUES (#{userId}, #{title}, #{content}, #{wordCount}, #{difficulty}, 1)")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Article article);

    @Select("SELECT * FROM article WHERE id=#{id} AND deleted=0")
    Article selectById(@Param("id") Long id);

    @Select("SELECT * FROM article WHERE user_id=#{userId} AND deleted=0 ORDER BY created_at DESC LIMIT #{offset}, #{limit}")
    java.util.List<Article> selectPage(@Param("userId") Long userId,
                                       @Param("offset") int offset, @Param("limit") int limit);

    @Select("SELECT COUNT(*) FROM article WHERE user_id=#{userId} AND deleted=0")
    int countByUser(@Param("userId") Long userId);

    @Update("UPDATE article SET deleted=1 WHERE id=#{id} AND user_id=#{userId}")
    int softDelete(@Param("id") Long id, @Param("userId") Long userId);
}
