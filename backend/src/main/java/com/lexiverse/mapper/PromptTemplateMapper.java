package com.lexiverse.mapper;

import com.lexiverse.entity.PromptTemplate;
import org.apache.ibatis.annotations.*;

public interface PromptTemplateMapper {

    /** 按 type 取当前启用版（is_active=1，最新优先） */
    @Select("SELECT * FROM prompt_template WHERE type = #{type} AND is_active = 1 " +
            "ORDER BY version DESC LIMIT 1")
    PromptTemplate selectActive(@Param("type") String type);
}
