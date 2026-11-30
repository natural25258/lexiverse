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
    /** 中文对照：JSON 数组，按段落与 content 对齐；可为 null */
    private String translation;
    private Integer wordCount;
    private String difficulty;
    private Integer questionCount;
    /** WORDLIST / EXPLORE */
    private String source;
    private Integer status;
    private Integer deleted;
    private LocalDateTime createdAt;
}
