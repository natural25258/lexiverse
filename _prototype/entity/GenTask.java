package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class GenTask {
    private Long id;
    private Long userId;
    /** JSON 数组字符串 */
    private String wordIds;
    private Long templateId;
    /** 0PENDING 1RUNNING 2SUCCESS 3FAILED */
    private Integer status;
    private Integer retryCount;
    private Double hitRatio;
    private String errorMsg;
    private Integer promptTokens;
    private Integer completionTokens;
    private Long articleId;
    private LocalDateTime createdAt;
    private LocalDateTime finishedAt;
}
