package com.elevate.backend.auth;

/**
 * Poll result for a mobile login attempt. {@code status} is one of
 * {@code pending}, {@code completed}, {@code failed} or {@code expired}. When
 * completed, {@code token} is the bearer token the app must store and send as
 * {@code Authorization: Bearer <token>}.
 */
public record MobileLoginPollResponse(String status, String token, UserResponse user, String message) {

	public static MobileLoginPollResponse from(MobileAuthService.PollResult result) {
		return new MobileLoginPollResponse(result.status(), result.token(), result.user(), result.message());
	}

}
