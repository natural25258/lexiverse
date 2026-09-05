package com.lexiverse.controller;

import com.lexiverse.mapper.*;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/dashboard")
@RequiredArgsConstructor
public class DashboardController {

    private final WordMapper wordMapper;
    private final ArticleMapper articleMapper;
    private final GenTaskMapper genTaskMapper;
    private final ReviewLogMapper reviewLogMapper;

    private static final Long USER_ID = 1L;

    @GetMapping
    public Map<String, Object> stats() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("wordTotal", wordMapper.countByUser(USER_ID));
        result.put("dueToday", wordMapper
                .selectDueForReview(USER_ID, java.time.LocalDate.now(), 9999).size());
        result.put("articleTotal", articleMapper.countByUser(USER_ID));
        result.put("taskTotal", genTaskMapper.selectPage(USER_ID, 0, 9999).size());
        result.put("reviewTotal", reviewLogMapper.countByUser(USER_ID));
        return result;
    }
}
