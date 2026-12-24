package com.elevate.backend.integration;

import com.elevate.backend.community.ProjectSupportService;
import com.elevate.backend.community.SupportType;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;

/**
 * Receives GitHub App webhook deliveries for {@code star} and {@code watch}
 * events. Signature verification uses the configured webhook secret
 * ({@code X-Hub-Signature-256}). Support rows are only updated for members who
 * already gave support through the app; webhooks never create new support.
 */
@RestController
@RequestMapping("/api/webhooks/github")
public class GitHubWebhookController {

	private static final Logger log = LoggerFactory.getLogger(GitHubWebhookController.class);

	private static final String SIGNATURE_PREFIX = "sha256=";

	private final ProjectSupportService support;

	private final GitHubStatsService stats;

	private final ObjectMapper objectMapper;

	private final String webhookSecret;

	public GitHubWebhookController(ProjectSupportService support, GitHubStatsService stats,
			ObjectMapper objectMapper, @Value("${app.github.webhook-secret:}") String webhookSecret) {
		this.support = support;
		this.stats = stats;
		this.objectMapper = objectMapper;
		this.webhookSecret = webhookSecret == null ? "" : webhookSecret.trim();
	}

	@PostMapping
	public void handle(@RequestHeader(value = "X-GitHub-Event", required = false) String event,
			@RequestHeader(value = "X-Hub-Signature-256", required = false) String signature,
			@RequestBody(required = false) byte[] payload) {
		byte[] body = payload == null ? new byte[0] : payload;
		verifySignature(body, signature);
		if (event == null || event.isBlank() || "ping".equals(event)) {
			return;
		}
		SupportType type = switch (event) {
			case "star" -> SupportType.STAR;
			case "watch" -> SupportType.WATCH;
			default -> null;
		};
		if (type == null) {
			return;
		}
		JsonNode root;
		try {
			root = objectMapper.readTree(body);
		}
		catch (Exception ex) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid webhook payload");
		}
		if (root == null || !root.isObject()) {
			return;
		}
		Boolean active = resolveActive(event, root.path("action").asText(""));
		if (active == null) {
			return;
		}
		String repositoryFullName = root.path("repository").path("full_name").asText("").trim();
		JsonNode senderIdNode = root.path("sender").path("id");
		if (repositoryFullName.isEmpty() || !senderIdNode.isNumber()) {
			log.debug("Ignoring GitHub {} webhook without repository or sender id", event);
			return;
		}
		long senderId = senderIdNode.asLong();
		int changed = support.applyGitHubWebhook(repositoryFullName, senderId, type, active);
		stats.evictForRepository(repositoryFullName);
		log.info("GitHub {} webhook ({}) for {} by GitHub user {} updated {} support row(s)", event,
				root.path("action").asText(""), repositoryFullName, senderId, changed);
	}

	private static Boolean resolveActive(String event, String action) {
		if ("star".equals(event)) {
			return switch (action) {
				case "created" -> Boolean.TRUE;
				case "deleted" -> Boolean.FALSE;
				default -> null;
			};
		}
		if ("watch".equals(event)) {
			return switch (action) {
				case "", "started" -> Boolean.TRUE;
				case "stopped", "deleted" -> Boolean.FALSE;
				default -> null;
			};
		}
		return null;
	}

	private void verifySignature(byte[] payload, String signature) {
		if (webhookSecret.isEmpty()) {
			throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
					"GitHub webhook secret is not configured");
		}
		if (signature == null || !signature.startsWith(SIGNATURE_PREFIX)) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid GitHub webhook signature");
		}
		String provided = signature.substring(SIGNATURE_PREFIX.length()).trim().toLowerCase(Locale.ROOT);
		String expected = hmacSha256Hex(payload, webhookSecret);
		if (!MessageDigest.isEqual(expected.getBytes(StandardCharsets.UTF_8),
				provided.getBytes(StandardCharsets.UTF_8))) {
			throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid GitHub webhook signature");
		}
	}

	static String hmacSha256Hex(byte[] payload, String secret) {
		try {
			Mac mac = Mac.getInstance("HmacSHA256");
			mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
			return HexFormat.of().formatHex(mac.doFinal(payload));
		}
		catch (GeneralSecurityException ex) {
			throw new IllegalStateException("Unable to verify GitHub webhook signature", ex);
		}
	}

}
