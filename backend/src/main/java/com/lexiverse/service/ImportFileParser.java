package com.lexiverse.service;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import lombok.extern.slf4j.Slf4j;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.stereotype.Service;

import java.io.ByteArrayInputStream;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

/**
 * 导入文件解析器（L3 + W1 + W2）：
 * - MIME/扩展名白名单：csv / xlsx
 * - W2 编码探测：CSV 先按 UTF-8 读，出现替换符则按 GBK 重读
 * - W1 表头探测：首行全部列都不是合法单词 → 视为表头
 */
@Slf4j
@Service
public class ImportFileParser {

    private static final List<String> ALLOWED_EXT = List.of("csv", "xlsx");
    private static final int MAX_ROWS = 2000;

    public record ParsedFile(List<String[]> rows, boolean hasHeader) {}

    public ParsedFile parse(byte[] bytes, String filename, String contentType) {
        return parse(bytes, filename, contentType, MAX_ROWS);
    }

    /** 自定义词库等大表场景的直行上限重载 */
    public ParsedFile parse(byte[] bytes, String filename, String contentType, int maxRows) {
        String ext = extOf(filename);
        if (!ALLOWED_EXT.contains(ext)) {
            throw new BizException(ErrorCode.BAD_PARAM, "仅支持 CSV / XLSX 文件");
        }
        if ("csv".equals(ext)) {
            return parseCsv(bytes, maxRows);
        }
        return parseXlsx(bytes, maxRows);
    }

    private ParsedFile parseCsv(byte[] bytes, int maxRows) {
        if (bytes.length > 2 * 1024 * 1024) {
            throw new BizException(ErrorCode.BAD_PARAM, "文件超过2MB上限");
        }
        // W2：UTF-8 优先，出现 U+FFFD 说明编码不对，降级 GBK
        String text = new String(bytes, StandardCharsets.UTF_8);
        if (text.indexOf('\uFFFD') >= 0) {
            try {
                text = new String(bytes, Charset.forName("GBK"));
            } catch (Exception e) {
                log.warn("GBK decode failed, fallback to UTF-8 with replacement");
            }
        }
        List<String[]> rows = new ArrayList<>();
        for (String line : text.split("\r?\n")) {
            if (line.isBlank()) continue;
            if (rows.size() >= maxRows) break;
            String[] cols = line.split(",(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)"); // 简易CSV引号感知
            for (int i = 0; i < cols.length; i++) {
                cols[i] = cols[i].replaceAll("^\"|\"$", "").strip();
            }
            rows.add(cols);
        }
        return new ParsedFile(rows, detectHeader(rows));
    }

    private ParsedFile parseXlsx(byte[] bytes, int maxRows) {
        List<String[]> rows = new ArrayList<>();
        try (Workbook wb = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            Sheet sheet = wb.getSheetAt(0);
            int limit = Math.min(sheet.getLastRowNum() + 1, maxRows);
            for (int i = 0; i < limit; i++) {
                Row row = sheet.getRow(i);
                if (row == null) continue;
                int colCount = Math.min(row.getLastCellNum(), 10);
                List<String> cols = new ArrayList<>();
                for (int c = 0; c < colCount; c++) {
                    Cell cell = row.getCell(c);
                    cols.add(cell == null ? "" : readCell(cell));
                }
                if (cols.stream().allMatch(String::isBlank)) continue;
                rows.add(cols.toArray(new String[0]));
            }
        } catch (BizException e) {
            throw e;
        } catch (Exception e) {
            log.error("xlsx parse failed", e);
            throw new BizException(ErrorCode.BAD_PARAM, "Excel 文件解析失败，请检查格式");
        }
        return new ParsedFile(rows, detectHeader(rows));
    }

    private String readCell(Cell cell) {
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue().strip();
            case NUMERIC -> {
                double v = cell.getNumericCellValue();
                yield (v == Math.floor(v)) ? String.valueOf((long) v) : String.valueOf(v);
            }
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            default -> "";
        };
    }

    /** W1：首行没有任何合法单词 → 视为表头 */
    private boolean detectHeader(List<String[]> rows) {
        if (rows.isEmpty()) return false;
        String[] first = rows.get(0);
        for (String col : first) {
            if (col != null && col.matches("(?i)^[A-Za-z][A-Za-z'-]{0,31}$")
                    && !col.matches("(?i)word|单词|词汇|text")) {
                return false; // 有合法单词，非表头
            }
        }
        return true;
    }

    private String extOf(String filename) {
        if (filename == null) return "";
        int dot = filename.lastIndexOf('.');
        return dot < 0 ? "" : filename.substring(dot + 1).toLowerCase();
    }
}
