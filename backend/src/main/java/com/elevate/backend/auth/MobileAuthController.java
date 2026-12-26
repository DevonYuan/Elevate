package com.elevate.backend.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.net.URI;

/**
 * Browser-assisted sign-in for native mobile apps.
 *
 * <p>
 * The app calls {@code start}, opens {@code loginUrl} in a system browser, and
 * polls {@code poll} until the browser flow completes. Because the flow uses a
 * short-lived server-side login attempt rather than session cookies, it works on
 * physical devices regardless of platform cookie handling, and the resulting
 * bearer token lets the app authenticate API calls and GitHub support actions.
 */
@RestController
@RequestMapping("/api/auth/mobile")
public class MobileAuthController {

	private final MobileAuthService mobileAuth;

	public MobileAuthController(MobileAuthService mobileAuth) {
		this.mobileAuth = mobileAuth;
	}

	@PostMapping("/start")
	public MobileLoginStartResponse start() {
		String loginId = mobileAuth.startLogin();
		String loginUrl = ServletUriComponentsBuilder.fromCurrentContextPath()
			.path("/api/auth/mobile/authorize")
			.queryParam("loginId", loginId)
			.build()
			.encode()
			.toUriString();
		return new MobileLoginStartResponse(loginId, loginUrl, mobileAuth.loginTtlSeconds());
	}

	@GetMapping("/authorize")
	public ResponseEntity<String> authorize(@RequestParam String loginId, HttpServletRequest request) {
		if (!mobileAuth.isLoginPending(loginId)) {
			return ResponseEntity.status(HttpStatus.BAD_REQUEST)
				.contentType(MediaType.TEXT_HTML)
				.body(page("Sign-in link expired",
						"This sign-in link has expired or was already used. Return to the Elevate app and try again."));
		}
		HttpSession session = request.getSession(true);
		session.setAttribute(MobileAuthService.MOBILE_LOGIN_ID_SESSION_ATTRIBUTE, loginId);
		String oauthStart = ServletUriComponentsBuilder.fromCurrentContextPath()
			.path("/oauth2/authorization/github")
			.build()
			.toUriString();
		return ResponseEntity.status(HttpStatus.FOUND).location(URI.create(oauthStart)).build();
	}

	@PostMapping("/poll")
	public MobileLoginPollResponse poll(@Valid @RequestBody MobileLoginPollRequest request) {
		return MobileLoginPollResponse.from(mobileAuth.poll(request.loginId()));
	}

	@GetMapping(value = "/done", produces = MediaType.TEXT_HTML_VALUE)
	public String done(@RequestParam(required = false) String status) {
		if ("failed".equalsIgnoreCase(status)) {
			return page("Sign-in failed",
					"GitHub sign-in did not complete. Return to the Elevate app and try again.");
		}
		return page("Signed in", "You are signed in. Return to the Elevate app to continue.");
	}

	private static String page(String title, String message) {
		return """
				<!doctype html>
				<html lang="en">
				<head>
				<meta charset="utf-8">
				<meta name="viewport" content="width=device-width, initial-scale=1">
				<title>%s</title>
				<style>
				body { margin: 0; min-height: 100vh; display: grid; place-items: center;
				       background: #f4f5f3; color: #1d2a28;
				       font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
				main { max-width: 420px; padding: 32px; text-align: center; }
				h1 { font-size: 26px; margin: 0 0 12px; }
				p { font-size: 16px; line-height: 1.5; color: #4b5b58; margin: 0; }
				</style>
				</head>
				<body>
				<main>
				<h1>%s</h1>
				<p>%s</p>
				</main>
				</body>
				</html>
				""".formatted(title, title, message);
	}

}
