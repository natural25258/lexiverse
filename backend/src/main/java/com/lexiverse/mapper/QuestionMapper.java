package com.lexiverse.mapper;

import com.lexiverse.entity.Question;
import org.apache.ibatis.annotations.*;

import java.util.List;

public interface QuestionMapper {

    @Insert("<script>" +
            "INSERT INTO question (article_id, seq, stem, options, answer, evidence, related_words, explanation) VALUES " +
            "<foreach item='q' collection='list' separator=','>" +
            "(#{q.articleId}, #{q.seq}, #{q.stem}, #{q.options}, #{q.answer}, #{q.evidence}, #{q.relatedWords}, #{q.explanation})" +
            "</foreach>" +
            "</script>")
    int batchInsert(@Param("list") List<Question> list);

    /** 含 answer——仅供判分与复盘使用，阅读页（实战模式）不得走此方法 */
    @Select("SELECT * FROM question WHERE article_id = #{articleId} ORDER BY seq")
    List<Question> selectByArticleId(@Param("articleId") Long articleId);
}
