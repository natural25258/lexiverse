package com.lexiverse.mapper;

import org.apache.ibatis.annotations.*;

import java.util.List;

public interface SyllabusWordMapper {

    /** 词典第一层：内置词库任意档中查该词的中文释义（difficulty 任意，LIMIT 1） */
    @Select("SELECT definition FROM syllabus_word " +
            "WHERE word_text = #{wordText} AND user_id IS NULL AND definition IS NOT NULL LIMIT 1")
    String selectBuiltinDefinition(@Param("wordText") String wordText);

    @Select("SELECT COUNT(*) FROM syllabus_word WHERE difficulty = #{difficulty} AND user_id IS NULL")
    int countBuiltin(@Param("difficulty") String difficulty);

    @Delete("DELETE FROM syllabus_word WHERE user_id = #{userId} AND difficulty = 'CUSTOM'")
    int deleteCustomByUser(@Param("userId") Long userId);

    @Insert("INSERT INTO syllabus_word (user_id, word_text, definition, difficulty) " +
            "VALUES (#{userId}, #{wordText}, #{definition}, 'CUSTOM')")
    int insertCustom(@Param("userId") Long userId, @Param("wordText") String wordText,
                     @Param("definition") String definition);

    /**
     * 探索模式抽词（DD-三 3.1）：排除已收录词（含软删，子查询覆盖 status=3 已掌握）；
     * excludeWords 为近 30 天已抽词等额外排除集（空列表时忽略）。
     * strict=false 时不再排除 excludeWords（第 4 步放宽）。
     */
    @Select("<script>" +
            "SELECT word_text, definition FROM syllabus_word sw " +
            "WHERE sw.difficulty = #{difficulty} " +
            "<choose>" +
            "<when test='custom'> AND sw.user_id = #{userId} </when>" +
            "<otherwise> AND sw.user_id IS NULL </otherwise>" +
            "</choose>" +
            "AND sw.word_text NOT IN (" +
            "  SELECT text FROM word WHERE user_id = #{userId}" +  // 含软删，防重复收录体验
            ")" +
            "<if test='strict and excludeWords != null and excludeWords.size() > 0'>" +
            "  AND sw.word_text NOT IN " +
            "  <foreach item='w' collection='excludeWords' open='(' separator=',' close=')'>#{w}</foreach>" +
            "</if>" +
            " ORDER BY RAND() LIMIT #{limit}" +
            "</script>")
    List<com.lexiverse.entity.SyllabusWord> selectRandom(@Param("userId") Long userId,
                                                         @Param("difficulty") String difficulty,
                                                         @Param("limit") int limit,
                                                         @Param("excludeWords") List<String> excludeWords,
                                                         @Param("strict") boolean strict,
                                                         @Param("custom") boolean custom);

    @Select("SELECT COUNT(*) FROM syllabus_word WHERE user_id = #{userId} AND difficulty = 'CUSTOM'")
    int countCustom(@Param("userId") Long userId);
}
