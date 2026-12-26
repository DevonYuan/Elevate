package com.elevate.backend.auth;

/**
 * Response from {@code POST /api/auth/mobile/start}. The mobile app opens
 * {@code loginUrl} in a browser and polls {@code loginId} until sign-in finishes.
 */
public record MobileLoginStartResponse(String loginId, String loginUrl, long expiresInSeconds) {
}
