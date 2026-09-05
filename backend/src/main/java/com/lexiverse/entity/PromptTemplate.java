package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class PromptTemplate {
    private Long id;
    private String name;
    /** ARTICLE_QUIZ / CN_DEF */
    private String type;
    private String content;
    private Integer version;
    private Integer isActive;
    private LocalDateTime createdAt;
}
