package com.elevate.backend.integration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.net.http.HttpClient;
import java.time.Duration;
import java.util.List;
import java.util.Map;

/**
 * Fetches public repository information from the GitHub REST API
 * ({@code GET /repos/{owner}/{repo}}). Requests use short timeouts and support an
 * optional server-side token via {@code GITHUB_API_TOKEN} to raise the API rate
 * limit.
 */
@Component
public class GitHubHttpClient implements GitHubClient {

	private static final Logger log = LoggerFactory.getLogger(GitHubHttpClient.class);

	private static final MediaType GITHUB_JSON = MediaType.parseMediaType("application/vnd.github+json");

	private static final String API_VERSION = "2022-11-28";

	private static final String USER_AGENT = "elevate-backend";

	private final RestClient restClient;

	private final String token;

	public GitHubHttpClient(@Value("${app.github.api-base-url:https://api.github.com}") String baseUrl,
			@Value("${app.github.api-token:}") String token,
			@Value("${app.github.connect-timeout:PT2S}") Duration connectTimeout,
			@Value("${app.github.read-timeout:PT3S}") Duration readTimeout) {
		this.token = token == null ? "" : token.trim();
		String effectiveBaseUrl = baseUrl == null || baseUrl.isBlank() ? "https://api.github.com" : baseUrl.trim();
		HttpClient jdkHttpClient = HttpClient.newBuilder()
			.connectTimeout(connectTimeout == null ? Duration.ofSeconds(2) : connectTimeout)
			.build();
		JdkClientHttpRequestFactory requestFactory = new JdkClientHttpRequestFactory(jdkHttpClient);
		requestFactory.setReadTimeout(readTimeout == null ? Duration.ofSeconds(3) : readTimeout);
		this.restClient = RestClient.builder().baseUrl(effectiveBaseUrl).requestFactory(requestFactory).build();
	}

	@Override
	public FetchResult fetchRepository(GitHubRepositoryRef reference, String etag) {
		try {
			return restClient.get()
				.uri(builder -> builder.path("/repos/{owner}/{repo}")
					.build(reference.owner(), reference.repo()))
				.headers(headers -> {
					headers.setAccept(List.of(GITHUB_JSON));
					headers.set("X-GitHub-Api-Version", API_VERSION);
					headers.set("User-Agent", USER_AGENT);
					if (!token.isEmpty()) {
						headers.setBearerAuth(token);
					}
					if (etag != null && !etag.isBlank()) {
						headers.setIfNoneMatch(etag);
					}
				})
				.exchange((request, response) -> {
					int status = response.getStatusCode().value();
					if (status == 200) {
						Map<?, ?> body = response.bodyTo(Map.class);
						Long stars = toLong(body == null ? null : body.get("stargazers_count"));
						Long forks = toLong(body == null ? null : body.get("forks_count"));
						if (stars == null || forks == null) {
							return FetchResult.error();
						}
						return FetchResult.ok(stars, forks, response.getHeaders().getETag());
					}
					if (status == 304) {
						return FetchResult.notModified();
					}
					if (status == 404) {
						return FetchResult.notFound();
					}
					if (status == 403 || status == 429 || status >= 500) {
						log.warn("GitHub API returned {} for {} (rate limit or server error)", status,
								reference.fullName());
					}
					return FetchResult.error();
				});
		}
		catch (RuntimeException ex) {
			log.warn("Unable to fetch GitHub stats for {}: {}", reference.fullName(), ex.getMessage());
			return FetchResult.error();
		}
	}

	@Override
	public StarStatus fetchStarStatus(GitHubRepositoryRef reference, String accessToken) {
		if (accessToken == null || accessToken.isBlank()) {
			return StarStatus.UNKNOWN;
		}
		try {
			return restClient.get()
				.uri(builder -> builder.path("/user/starred/{owner}/{repo}")
					.build(reference.owner(), reference.repo()))
				.headers(headers -> {
					headers.setAccept(List.of(GITHUB_JSON));
					headers.set("X-GitHub-Api-Version", API_VERSION);
					headers.set("User-Agent", USER_AGENT);
					headers.setBearerAuth(accessToken.trim());
				})
				.exchange((request, response) -> {
					int status = response.getStatusCode().value();
					if (status == 204 || status == 200) {
						return StarStatus.STARRED;
					}
					if (status == 404) {
						return StarStatus.NOT_STARRED;
					}
					if (status == 403 || status == 429 || status >= 500) {
						log.warn("GitHub star status request returned {} for {}", status, reference.fullName());
					}
					return StarStatus.UNKNOWN;
				});
		}
		catch (RuntimeException ex) {
			log.warn("Unable to fetch GitHub star status for {}: {}", reference.fullName(), ex.getMessage());
			return StarStatus.UNKNOWN;
		}
	}

	private static Long toLong(Object value) {
		return value instanceof Number number ? number.longValue() : null;
	}

}
