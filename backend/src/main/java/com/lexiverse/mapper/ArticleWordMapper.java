package com.lexiverse.mapper;

import com.lexiverse.entity.ArticleWord;
import org.apache.ibatis.annotations.*;

import java.util.List;

public interface ArticleWordMapper {

    @Insert("<script>" +
            "INSERT INTO article_word (article_id, word_id, word_text, hit, occurrences, context_sentence) VALUES " +
            "<foreach item='w' collection='list' separator=','>" +
            "(#{w.articleId}, #{w.wordId}, #{w.wordText}, #{w.hit}, #{w.occurrences}, #{w.contextSentence})" +
            "</foreach>" +
            "</script>")
    int batchInsert(@Param("list") List<ArticleWord> list);

    @Select("SELECT * FROM article_word WHERE article_id = #{articleId}")
    List<ArticleWord> selectByArticleId(@Param("articleId") Long articleId);

    /** 探索模式词收录后回填 word_id（DD-一 ①：复盘点"加入生词本"） */
    @Update("UPDATE article_word SET word_id = #{wordId} " +
            "WHERE article_id = #{articleId} AND word_text = #{wordText} AND word_id IS NULL")
    int backfillWordId(@Param("articleId") Long articleId, @Param("wordText") String wordText,
                       @Param("wordId") Long wordId);
}
