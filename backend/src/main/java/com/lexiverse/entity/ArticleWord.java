package com.lexiverse.entity;

import lombok.Data;

@Data
public class ArticleWord {
    private Long id;
    private Long articleId;
    /** NULL = 探索模式未收录的目标词 */
    private Long wordId;
    private String wordText;
    private Integer hit;
    private Integer occurrences;
    private String contextSentence;
}
