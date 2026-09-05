package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class GenTask {
    private Long id;
    private Long userId;
    /** SHORTLIST / EXPLORE */
    private String genType;
    /** SHORTLIST：词id JSON数组 */
    private String wordIds;
    /** EXPLORE：{difficulty, words:[...]} */
    private String exploreConfig;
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
