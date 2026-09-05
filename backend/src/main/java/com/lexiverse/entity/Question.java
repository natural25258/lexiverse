package com.lexiverse.entity;

import lombok.Data;

@Data
public class Question {
    private Long id;
    private Long articleId;
    private Integer seq;
    private String stem;
    /** JSON: [{"key":"A","text":"..."},...] */
    private String options;
    private String answer;
    /** 答案定位句（原文逐字） */
    private String evidence;
    /** 考察目标词，逗号分隔 */
    private String relatedWords;
    private String explanation;
}
