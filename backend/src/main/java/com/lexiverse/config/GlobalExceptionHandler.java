package com.lexiverse.config;

import com.lexiverse.common.ApiResponse;
import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

@Slf4j
@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(BizException.class)
    public ResponseEntity<ApiResponse<Void>> biz(BizException e) {
        HttpStatus status = switch (e.getErrorCode()) {
            case UNAUTHORIZED, BAD_CREDENTIAL -> HttpStatus.UNAUTHORIZED;
            case QUOTA_EXCEEDED, TASK_RUNNING, USERNAME_EXISTS -> HttpStatus.FORBIDDEN;
            case TOO_FREQUENT -> HttpStatus.TOO_MANY_REQUESTS;
            case NOT_FOUND, BAD_PARAM -> HttpStatus.BAD_REQUEST;
            default -> HttpStatus.INTERNAL_SERVER_ERROR;
        };
        // USERNAME_EXISTS 语义上是注册冲突，契约定义为 400 段
        if (e.getErrorCode() == ErrorCode.USERNAME_EXISTS) {
            status = HttpStatus.BAD_REQUEST;
        }
        return ResponseEntity.status(status)
                .body(ApiResponse.error(e.getErrorCode(), e.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ApiResponse<Void>> badParam(IllegalArgumentException e) {
        return ResponseEntity.badRequest()
                .body(ApiResponse.error(ErrorCode.BAD_PARAM, e.getMessage()));
    }

    /** 畸形请求体（非法JSON/编码错误）归为参数错误，不进 500 */
    @ExceptionHandler(org.springframework.http.converter.HttpMessageNotReadableException.class)
    public ResponseEntity<ApiResponse<Void>> unreadable(Exception e) {
        return ResponseEntity.badRequest()
                .body(ApiResponse.error(ErrorCode.BAD_PARAM, "请求体格式错误"));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ApiResponse<Void>> uploadTooLarge(MaxUploadSizeExceededException e) {
        return ResponseEntity.badRequest()
                .body(ApiResponse.error(ErrorCode.BAD_PARAM, "文件超过2MB上限"));
    }

    /** 兜底：编码清单 B1——绝不把 500 裸抛给前端，统一 50001 + 脱敏信息 */
    @ExceptionHandler(Exception.class)
    public ResponseEntity<ApiResponse<Void>> serverError(Exception e) {
        log.error("unhandled exception", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(ApiResponse.error(ErrorCode.INTERNAL, null));
    }
}
