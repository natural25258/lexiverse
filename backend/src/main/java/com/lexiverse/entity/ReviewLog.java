package com.lexiverse.entity;

import lombok.Data;
import java.time.LocalDateTime;

@Data
public class ReviewLog {
    private Long id;
    private Long userId;
    private Long wordId;
    private Long articleId;
    /** SM-2 quality 5/3/1 */
    private Integer quality;
    private Integer prevInterval;
    private Integer newInterval;
    private LocalDateTime createdAt;
}
