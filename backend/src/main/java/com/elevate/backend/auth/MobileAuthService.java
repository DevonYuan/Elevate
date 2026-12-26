package com.elevate.backend.auth;

import com.elevate.backend.user.User;
import com.elevate.backend.user.UserService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Server-side state for native mobile sign-in.
 *
 * <p>
 * Mobile apps cannot rely on browser session cookies, so sign-in works in two
 * steps: the app starts a short-lived login attempt and opens the backend OAuth
 * flow in a browser; once GitHub redirects back, the backend marks the attempt
 * completed with the member's GitHub access token. The app polls the attempt and
 * receives a one-time bearer session token on completion. Tokens are kept in
 * memory, so restarting the backend signs mobile members out.
 */
@Service
public class MobileAuthService {

	public static final String MOBILE_LOGIN_ID_SESSION_ATTRIBUTE = "elevate.mobileLoginId";

	public static final String STATUS_PENDING = "pending";

	public static final String STATUS_COMPLETED = "completed";

	public static final String STATUS_FAILED = "failed";

	public static final String STATUS_EXPIRED = "expired";

	private static final SecureRandom RANDOM = new SecureRandom();

	private static final Duration DEFAULT_LOGIN_TTL = Duration.ofMinutes(5);

	private static final Duration DEFAULT_SESSION_TTL = Duration.ofDays(7);

	private static final int TOKEN_BYTES = 32;

	private final UserService users;

	private final Duration loginTtl;

	private final Duration sessionTtl;

	private final Map<String, PendingLogin> pendingLogins = new ConcurrentHashMap<>();

	private final Map<String, MobileSession> sessions = new ConcurrentHashMap<>();

	public MobileAuthService(UserService users, @Value("${app.mobile.login-ttl:PT5M}") Duration loginTtl,
			@Value("${app.mobile.session-ttl:P7D}") Duration sessionTtl) {
		this.users = users;
		this.loginTtl = positiveOrDefault(loginTtl, DEFAULT_LOGIN_TTL);
		this.sessionTtl = positiveOrDefault(sessionTtl, DEFAULT_SESSION_TTL);
	}

	/**
	 * Starts a new pending mobile login attempt and returns its opaque id.
	 */
	public String startLogin() {
		cleanup();
		String loginId = randomToken();
		pendingLogins.put(loginId, new PendingLogin(Instant.now().plus(loginTtl)));
		return loginId;
	}

	public long loginTtlSeconds() {
		return Math.max(1, loginTtl.toSeconds());
	}

	/**
	 * Whether the login attempt exists, has not expired and is still waiting for
	 * the browser OAuth flow to finish.
	 */
	public boolean isLoginPending(String loginId) {
		if (loginId == null || loginId.isBlank()) {
			return false;
		}
		PendingLogin login = pendingLogins.get(loginId);
		if (login == null) {
			return false;
		}
		if (login.expiresAt.isBefore(Instant.now())) {
			pendingLogins.remove(loginId, login);
			return false;
		}
		synchronized (login) {
			return login.status == LoginStatus.PENDING;
		}
	}

	public void completeLogin(String loginId, long githubId, String githubAccessToken) {
		PendingLogin login = pendingLogins.get(loginId);
		if (login == null) {
			return;
		}
		synchronized (login) {
			if (login.status != LoginStatus.PENDING || login.expiresAt.isBefore(Instant.now())) {
				return;
			}
			login.status = LoginStatus.COMPLETED;
			login.githubId = githubId;
			login.githubAccessToken = githubAccessToken;
		}
	}

	public void failLogin(String loginId, String message) {
		PendingLogin login = pendingLogins.get(loginId);
		if (login == null) {
			return;
		}
		synchronized (login) {
			if (login.status != LoginStatus.PENDING) {
				return;
			}
			login.status = LoginStatus.FAILED;
			login.failureMessage = message;
		}
	}

	public void clearLogin(String loginId) {
		if (loginId != null) {
			pendingLogins.remove(loginId);
		}
	}

	/**
	 * Polls a login attempt. Completed attempts are consumed and yield a one-time
	 * bearer session token; unknown/expired attempts report {@code expired}.
	 */
	public PollResult poll(String loginId) {
		if (loginId == null || loginId.isBlank()) {
			return PollResult.expired();
		}
		PendingLogin login = pendingLogins.get(loginId);
		if (login == null) {
			return PollResult.expired();
		}
		if (login.expiresAt.isBefore(Instant.now())) {
			pendingLogins.remove(loginId, login);
			return PollResult.expired();
		}
		synchronized (login) {
			if (login.status == LoginStatus.PENDING) {
				return PollResult.pending();
			}
			pendingLogins.remove(loginId, login);
			if (login.status == LoginStatus.FAILED) {
				String message = login.failureMessage == null || login.failureMessage.isBlank()
						? "GitHub sign-in failed." : login.failureMessage;
				return PollResult.failed(message);
			}
			Optional<User> user = login.githubId == null ? Optional.empty()
					: users.findByGitHubId(login.githubId);
			if (user.isEmpty()) {
				return PollResult.failed("The GitHub account could not be matched to an Elevate profile.");
			}
			String token = createSession(login.githubId, login.githubAccessToken);
			return PollResult.completed(token, UserResponse.from(user.get()));
		}
	}

	public Optional<MobileSession> authenticate(String token) {
		if (token == null || token.isBlank()) {
			return Optional.empty();
		}
		MobileSession session = sessions.get(token);
		if (session == null) {
			return Optional.empty();
		}
		if (session.expiresAt().isBefore(Instant.now())) {
			sessions.remove(token, session);
			return Optional.empty();
		}
		return Optional.of(session);
	}

	public boolean revoke(String token) {
		if (token == null || token.isBlank()) {
			return false;
		}
		return sessions.remove(token) != null;
	}

	public Optional<String> githubAccessToken(String token) {
		return authenticate(token).map(MobileSession::githubAccessToken)
			.filter(accessToken -> accessToken != null && !accessToken.isBlank());
	}

	private String createSession(long githubId, String githubAccessToken) {
		cleanup();
		String token = randomToken();
		sessions.put(token, new MobileSession(githubId, githubAccessToken, Instant.now().plus(sessionTtl)));
		return token;
	}

	private void cleanup() {
		Instant now = Instant.now();
		pendingLogins.entrySet().removeIf(entry -> entry.getValue().expiresAt.isBefore(now));
		sessions.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
	}

	private static Duration positiveOrDefault(Duration value, Duration fallback) {
		if (value == null || value.isZero() || value.isNegative()) {
			return fallback;
		}
		return value;
	}

	private static String randomToken() {
		byte[] bytes = new byte[TOKEN_BYTES];
		RANDOM.nextBytes(bytes);
		return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
	}

	private enum LoginStatus {

		PENDING, COMPLETED, FAILED

	}

	private static final class PendingLogin {

		private final Instant expiresAt;

		private LoginStatus status = LoginStatus.PENDING;

		private Long githubId;

		private String githubAccessToken;

		private String failureMessage;

		private PendingLogin(Instant expiresAt) {
			this.expiresAt = expiresAt;
		}

	}

	public record MobileSession(long githubId, String githubAccessToken, Instant expiresAt) {
	}

	public record PollResult(String status, String token, UserResponse user, String message) {

		public static PollResult pending() {
			return new PollResult(STATUS_PENDING, null, null, null);
		}

		public static PollResult completed(String token, UserResponse user) {
			return new PollResult(STATUS_COMPLETED, token, user, null);
		}

		public static PollResult failed(String message) {
			return new PollResult(STATUS_FAILED, null, null, message);
		}

		public static PollResult expired() {
			return new PollResult(STATUS_EXPIRED, null, null, null);
		}

	}

}
