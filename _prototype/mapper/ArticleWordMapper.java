package com.lexiverse.mapper;

import org.apache.ibatis.annotations.*;

public interface ArticleWordMapper {

    @Insert("INSERT INTO article_word (article_id, word_id, hit, occurrences, context_sentence) " +
            "VALUES (#{articleId}, #{wordId}, #{hit}, #{occurrences}, #{contextSentence})")
    int insert(@Param("articleId") Long articleId, @Param("wordId") Long wordId,
               @Param("hit") int hit, @Param("occurrences") int occurrences,
               @Param("contextSentence") String contextSentence);

    @Select("SELECT word_id FROM article_word WHERE article_id=#{articleId}")
    java.util.List<Long> selectWordIds(@Param("articleId") Long articleId);
}
