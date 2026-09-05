package com.lexiverse.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.lexiverse.entity.GenTask;
import com.lexiverse.mapper.GenTaskMapper;
import com.lexiverse.mapper.WordMapper;
import com.lexiverse.service.GenerateService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/generate")
@RequiredArgsConstructor
public class GenerateController {

    private final GenTaskMapper genTaskMapper;
    private final WordMapper wordMapper;
    private final GenerateService generateService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    private static final Long USER_ID = 1L;

    /** 发起生成任务。body: {"wordIds":[...]}，5~15 词 */
    @PostMapping
    public Map<String, Object> create(@RequestBody Map<String, List<Long>> body) throws Exception {
        List<Long> wordIds = body.get("wordIds");
        if (wordIds == null || wordIds.size() < 3 || wordIds.size() > 20) {
            throw new IllegalArgumentException("wordIds must contain 3-20 words");
        }
        GenTask task = new GenTask();
        task.setUserId(USER_ID);
        task.setWordIds(objectMapper.writeValueAsString(wordIds));
        task.setTemplateId(1L);
        genTaskMapper.insert(task);

        generateService.executeTask(task.getId());
        return Map.of("taskId", task.getId());
    }

    /** 轮询任务状态 */
    @GetMapping("/{id}/status")
    public Map<String, Object> status(@PathVariable Long id) {
        GenTask task = genTaskMapper.selectById(id);
        if (task == null) {
            return Map.of("status", "NOT_FOUND");
        }
        Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("status", switch (task.getStatus()) {
            case 0 -> "PENDING";
            case 1 -> "RUNNING";
            case 2 -> "SUCCESS";
            default -> "FAILED";
        });
        result.put("articleId", task.getArticleId());
        result.put("hitRatio", task.getHitRatio());
        result.put("errorMsg", task.getErrorMsg());
        return result;
    }

    /** 历史任务 */
    @GetMapping("/tasks")
    public List<GenTask> tasks(@RequestParam(defaultValue = "1") int page,
                               @RequestParam(defaultValue = "20") int size) {
        return genTaskMapper.selectPage(USER_ID, (page - 1) * size, size);
    }
}
