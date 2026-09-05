package com.lexiverse;

import org.mybatis.spring.annotation.MapperScan;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
@MapperScan("com.lexiverse.mapper")
public class LexiVerseApplication {
    public static void main(String[] args) {
        SpringApplication.run(LexiVerseApplication.class, args);
    }
}
