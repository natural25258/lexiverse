package com.lexiverse.mapper;

import com.lexiverse.entity.DictCache;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;

public interface DictCacheMapper {

    @Select("SELECT * FROM dict_cache WHERE word_text = #{wordText}")
    DictCache selectByWord(@Param("wordText") String wordText);

    /** INSERT IGNORE：并发写去重（W3），先到者生效 */
    @Insert("INSERT IGNORE INTO dict_cache (word_text, en_definition, cn_definition, source) " +
            "VALUES (#{wordText}, #{enDefinition}, #{cnDefinition}, #{source})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insertIgnore(DictCache cache);
}
