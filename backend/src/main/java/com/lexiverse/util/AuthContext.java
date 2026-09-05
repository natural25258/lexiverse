package com.lexiverse.util;

import com.lexiverse.common.BizException;
import com.lexiverse.common.ErrorCode;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** 从当前请求读取 JWT 过滤器注入的 userId */
public class AuthContext {

    public static Long currentUserId() {
        var attrs = (ServletRequestAttributes) RequestContextHolder.getRequestAttributes();
        if (attrs == null) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
        Object userId = attrs.getRequest().getAttribute("lexiverse.userId");
        if (userId == null) {
            throw new BizException(ErrorCode.UNAUTHORIZED);
        }
        return (Long) userId;
    }
}
