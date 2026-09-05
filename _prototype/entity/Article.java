package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class Article {
    private Long id;
    private Long userId;
    private String title;
    /** 正文，目标词以 [[word]] 标记 */
    private String content;
    private Integer wordCount;
    private String difficulty;
    private Integer status;
    private Integer deleted;
    private LocalDateTime createdAt;
}
