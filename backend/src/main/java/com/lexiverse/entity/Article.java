package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class Article {
    private Long id;
    private Long userId;
    private String title;
    /** 正文，目标词以 [[词形]] 标记（后端注入，Q4 决策） */
    private String content;
    private Integer wordCount;
    private String difficulty;
    private Integer questionCount;
    /** WORDLIST / EXPLORE */
    private String source;
    private Integer status;
    private Integer deleted;
    private LocalDateTime createdAt;
}
