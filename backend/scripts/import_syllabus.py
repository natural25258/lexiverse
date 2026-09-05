# -*- coding: utf-8 -*-
"""
词境 LexiVerse 内置词库灌入脚本（第三批）
数据源：KyleBing/english-vocabulary（GitHub），四档：CET4 / CET6 / KAOYAN / TOEFL
格式：单词\t词性+中文释义（UTF-8）

产出：syllabus_seed.sql（幂等：先 DELETE 内置行再 INSERT）
用法：py import_syllabus.py  生成 SQL
      mysql -uroot -p < syllabus_seed.sql  导入
"""
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(HERE, "syllabus_data")
OUT = os.path.join(HERE, "syllabus_seed.sql")

MAP = {"CET4.txt": "CET4", "CET6.txt": "CET6",
       "KAOYAN.txt": "KAOYAN", "TOEFL.txt": "TOEFL"}

WORD_RE = re.compile(r"^[A-Za-z][A-Za-z'\-]*$")


def esc(s: str) -> str:
    return s.replace("\\", "\\\\").replace("'", "\\'")


def main():
    rows = []          # (word_text, definition, difficulty) 已全局去重
    seen = set()
    stats = {}
    for fname, diff in MAP.items():
        path = os.path.join(DATA_DIR, fname)
        count = dup = bad = 0
        with open(path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                parts = line.split("\t", 1)
                word = parts[0].strip().lower()
                definition = parts[1].strip() if len(parts) > 1 else ""
                if not WORD_RE.match(word) or len(word) > 64:
                    bad += 1
                    continue
                if word in seen:
                    dup += 1
                    continue
                seen.add(word)
                if len(definition) > 500:
                    definition = definition[:500]
                rows.append((word, definition, diff))
                count += 1
        stats[diff] = (count, dup, bad)

    with open(OUT, "w", encoding="utf-8") as f:
        f.write("-- 词境内置词库种子（import_syllabus.py 生成，幂等可重复执行）\n")
        f.write("USE lexiverse;\n")
        f.write("DELETE FROM syllabus_word WHERE user_id IS NULL;\n")
        f.write("START TRANSACTION;\n")
        batch = []
        for word, definition, diff in rows:
            batch.append(
                f"(NULL, '{esc(word)}', {("'" + esc(definition) + "'") if definition else 'NULL'}, '{diff}')"
            )
            if len(batch) >= 1000:
                f.write("INSERT INTO syllabus_word "
                        "(user_id, word_text, definition, difficulty) VALUES\n"
                        + ",\n".join(batch) + ";\n")
                batch = []
        if batch:
            f.write("INSERT INTO syllabus_word "
                    "(user_id, word_text, definition, difficulty) VALUES\n"
                    + ",\n".join(batch) + ";\n")
        f.write("COMMIT;\n")

    total = len(rows)
    print(f"总计灌入 {total} 词 -> {OUT}")
    for diff, (c, d, b) in stats.items():
        print(f"  {diff}: 有效 {c}，跨档重复跳过 {d}，非法行 {b}")


if __name__ == "__main__":
    main()
