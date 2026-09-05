package com.lexiverse.controller;

import com.lexiverse.entity.Word;
import com.lexiverse.mapper.WordMapper;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/words")
@RequiredArgsConstructor
public class WordController {

    private final WordMapper wordMapper;
    private static final Long USER_ID = 1L;

    @GetMapping
    public Map<String, Object> list(@RequestParam(required = false) Integer status,
                                     @RequestParam(required = false) String keyword,
                                     @RequestParam(defaultValue = "1") int page,
                                     @RequestParam(defaultValue = "50") int size) {
        int offset = (page - 1) * size;
        List<Word> words = wordMapper.selectPage(USER_ID, status, keyword, offset, size);
        int total = wordMapper.countByUser(USER_ID);
        return Map.of("total", total, "items", words);
    }

    /** 单个添加，重复词幂等返回已有记录 */
    @PostMapping
    public Map<String, Object> add(@RequestBody Map<String, String> body) {
        String text = body.getOrDefault("text", "").trim().toLowerCase();
        if (text.isEmpty()) {
            throw new IllegalArgumentException("text required");
        }
        Word existing = wordMapper.selectByUserAndText(USER_ID, text);
        if (existing != null) {
            return Map.of("id", existing.getId(), "text", existing.getText(), "duplicated", true);
        }
        Word word = new Word();
        word.setUserId(USER_ID);
        word.setText(text);
        word.setDefinition(body.get("definition"));
        word.setSource(body.getOrDefault("source", "manual"));
        wordMapper.insert(word);
        return Map.of("id", word.getId(), "text", word.getText(), "duplicated", false);
    }

    /** 批量导入：每行一个词，可带 "word|释义" 格式 */
    @PostMapping("/import")
    public Map<String, Object> importWords(@RequestBody Map<String, String> body) {
        String raw = body.getOrDefault("text", "");
        int added = 0, duplicated = 0;
        for (String line : raw.split("\n")) {
            String s = line.trim();
            if (s.isEmpty()) continue;
            String[] parts = s.split("\\|", 2);
            String text = parts[0].trim().toLowerCase();
            String definition = parts.length > 1 ? parts[1].trim() : null;
            if (text.isEmpty() || !text.matches("[a-zA-Z'-]+")) continue;
            if (wordMapper.selectByUserAndText(USER_ID, text) != null) {
                duplicated++;
                continue;
            }
            Word word = new Word();
            word.setUserId(USER_ID);
            word.setText(text);
            word.setDefinition(definition);
            word.setSource("import");
            wordMapper.insert(word);
            added++;
        }
        return Map.of("added", added, "duplicated", duplicated);
    }

    /** 今日待复习词 */
    @GetMapping("/due")
    public List<Word> due(@RequestParam(defaultValue = "15") int limit) {
        return wordMapper.selectDueForReview(USER_ID, java.time.LocalDate.now(), limit);
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@PathVariable Long id) {
        wordMapper.softDelete(id, USER_ID);
        return Map.of("ok", true);
    }
}
