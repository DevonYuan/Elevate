package com.elevate.backend.integration;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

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

	private static final int MAX_REDIRECTS = 3;

	private final RestClient restClient;

	private final RestClient graphqlClient;

	private final String graphqlUrl;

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
		this.graphqlUrl = graphqlUrl(effectiveBaseUrl);
		this.graphqlClient = RestClient.builder().requestFactory(requestFactory).build();
	}

	private static String graphqlUrl(String apiBaseUrl) {
		String trimmed = apiBaseUrl.trim();
		while (trimmed.endsWith("/")) {
			trimmed = trimmed.substring(0, trimmed.length() - 1);
		}
		if (trimmed.endsWith("/api/v3")) {
			return trimmed.substring(0, trimmed.length() - "/v3".length()) + "/graphql";
		}
		return trimmed + "/graphql";
	}

	@Override
	public RepositoryAvailability checkRepository(GitHubRepositoryRef reference) {
		return switch (fetchRepository(reference, null).status()) {
			case OK, NOT_MODIFIED -> RepositoryAvailability.AVAILABLE;
			case NOT_FOUND -> RepositoryAvailability.NOT_FOUND;
			case ERROR -> RepositoryAvailability.UNKNOWN;
		};
	}

	@Override
	public FetchResult fetchRepository(GitHubRepositoryRef reference, String etag) {
		return fetchRepository(reference, etag, 0);
	}

	private FetchResult fetchRepository(GitHubRepositoryRef reference, String etag, int redirectCount) {
		try {
			Outcome<FetchResult> outcome = restClient.get()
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
					if (isRedirect(status)) {
						return Outcome.redirect(response.getHeaders().getFirst(HttpHeaders.LOCATION));
					}
					if (status == 200) {
						Map<?, ?> body = response.bodyTo(Map.class);
						Long stars = toLong(body == null ? null : body.get("stargazers_count"));
						Long forks = toLong(body == null ? null : body.get("forks_count"));
						// GitHub's watchers count is subscribers_count; watchers_count is an alias for stars.
						Long watchers = toLong(body == null ? null : body.get("subscribers_count"));
						if (stars == null || forks == null || watchers == null) {
							return Outcome.value(FetchResult.error());
						}
						return Outcome.value(FetchResult.ok(stars, forks, watchers,
								response.getHeaders().getETag()));
					}
					if (status == 304) {
						return Outcome.value(FetchResult.notModified());
					}
					if (status == 404) {
						return Outcome.value(FetchResult.notFound());
					}
					log.warn("GitHub API returned {} for {} (rate limit or server error)", status,
							reference.fullName());
					return Outcome.value(FetchResult.error());
				});
			if (outcome.redirectLocation() != null) {
				if (redirectCount >= MAX_REDIRECTS) {
					log.warn("Too many GitHub redirects fetching stats for {}", reference.fullName());
					return FetchResult.error();
				}
				Optional<GitHubRepositoryRef> resolved = resolveRedirect(outcome.redirectLocation(), token);
				if (resolved.isEmpty()) {
					log.warn("Unable to resolve GitHub redirect for {}", reference.fullName());
					return FetchResult.error();
				}
				log.info("GitHub repository {} redirected to {}", reference.fullName(), resolved.get().fullName());
				return fetchRepository(resolved.get(), etag, redirectCount + 1);
			}
			return outcome.value();
		}
		catch (RuntimeException ex) {
			log.warn("Unable to fetch GitHub stats for {}: {}", reference.fullName(), ex.getMessage());
			return FetchResult.error();
		}
	}

	@Override
	public StarStatus fetchStarStatus(GitHubRepositoryRef reference, String accessToken) {
		return fetchStarStatus(reference, accessToken, 0);
	}

	private StarStatus fetchStarStatus(GitHubRepositoryRef reference, String accessToken, int redirectCount) {
		if (accessToken == null || accessToken.isBlank()) {
			return StarStatus.UNKNOWN;
		}
		try {
			Outcome<StarStatus> outcome = restClient.get()
				.uri(builder -> builder.path("/user/starred/{owner}/{repo}")
					.build(reference.owner(), reference.repo()))
				.headers(headers -> starMutationHeaders(headers, accessToken))
				.exchange((request, response) -> {
					int status = response.getStatusCode().value();
					if (isRedirect(status)) {
						return Outcome.redirect(response.getHeaders().getFirst(HttpHeaders.LOCATION));
					}
					if (status == 204 || status == 200) {
						return Outcome.value(StarStatus.STARRED);
					}
					if (status == 404) {
						return Outcome.value(StarStatus.NOT_STARRED);
					}
					log.warn("GitHub star status request returned {} for {}", status, reference.fullName());
					return Outcome.value(StarStatus.UNKNOWN);
				});
			if (outcome.redirectLocation() != null) {
				if (redirectCount >= MAX_REDIRECTS) {
					return StarStatus.UNKNOWN;
				}
				Optional<GitHubRepositoryRef> resolved = resolveRedirect(outcome.redirectLocation(), accessToken);
				if (resolved.isEmpty()) {
					return StarStatus.UNKNOWN;
				}
				return fetchStarStatus(resolved.get(), accessToken, redirectCount + 1);
			}
			return outcome.value();
		}
		catch (RuntimeException ex) {
			log.warn("Unable to fetch GitHub star status for {}: {}", reference.fullName(), ex.getMessage());
			return StarStatus.UNKNOWN;
		}
	}

	@Override
	public StarMutationStatus updateStar(GitHubRepositoryRef reference, String accessToken, boolean starred) {
		return updateStar(reference, accessToken, starred, 0);
	}

	private StarMutationStatus updateStar(GitHubRepositoryRef reference, String accessToken, boolean starred,
			int redirectCount) {
		if (accessToken == null || accessToken.isBlank()) {
			return StarMutationStatus.UNAUTHORIZED;
		}
		String path = "/user/starred/{owner}/{repo}";
		try {
			Outcome<StarMutationStatus> outcome;
			if (starred) {
				outcome = restClient.put()
					.uri(builder -> builder.path(path).build(reference.owner(), reference.repo()))
					.headers(headers -> starMutationHeaders(headers, accessToken))
					.body(new byte[0])
					.exchange((request, response) -> {
						int status = response.getStatusCode().value();
						if (isRedirect(status)) {
							return Outcome.redirect(response.getHeaders().getFirst(HttpHeaders.LOCATION));
						}
						return Outcome.value(mapStarMutation(status, reference, true));
					});
			}
			else {
				outcome = restClient.delete()
					.uri(builder -> builder.path(path).build(reference.owner(), reference.repo()))
					.headers(headers -> starMutationHeaders(headers, accessToken))
					.exchange((request, response) -> {
						int status = response.getStatusCode().value();
						if (isRedirect(status)) {
							return Outcome.redirect(response.getHeaders().getFirst(HttpHeaders.LOCATION));
						}
						return Outcome.value(mapStarMutation(status, reference, false));
					});
			}
			if (outcome.redirectLocation() != null) {
				if (redirectCount >= MAX_REDIRECTS) {
					return StarMutationStatus.ERROR;
				}
				Optional<GitHubRepositoryRef> resolved = resolveRedirect(outcome.redirectLocation(), accessToken);
				if (resolved.isEmpty()) {
					return StarMutationStatus.ERROR;
				}
				log.info("GitHub repository {} redirected to {} during star update", reference.fullName(),
						resolved.get().fullName());
				return updateStar(resolved.get(), accessToken, starred, redirectCount + 1);
			}
			return outcome.value();
		}
		catch (RuntimeException ex) {
			log.warn("Unable to update GitHub star for {}: {}", reference.fullName(), ex.getMessage());
			return StarMutationStatus.ERROR;
		}
	}

	@Override
	public WatchStatus fetchWatchStatus(GitHubRepositoryRef reference, String accessToken) {
		if (accessToken == null || accessToken.isBlank()) {
			return WatchStatus.UNKNOWN;
		}
		return fetchWatchStatusGraphQL(reference, accessToken);
	}

	@Override
	public WatchMutationStatus updateWatch(GitHubRepositoryRef reference, String accessToken, boolean watching) {
		if (accessToken == null || accessToken.isBlank()) {
			return WatchMutationStatus.UNAUTHORIZED;
		}
		return updateWatchGraphQL(reference, accessToken, watching);
	}

	private static void starMutationHeaders(HttpHeaders headers, String accessToken) {
		headers.setAccept(List.of(GITHUB_JSON));
		headers.set("X-GitHub-Api-Version", API_VERSION);
		headers.set("User-Agent", USER_AGENT);
		headers.setBearerAuth(accessToken.trim());
	}

	private static StarMutationStatus mapStarMutation(int status, GitHubRepositoryRef reference, boolean starred) {
		if (status == 204 || status == 200 || status == 304) {
			return starred ? StarMutationStatus.STARRED : StarMutationStatus.UNSTARRED;
		}
		if (status == 401) {
			return StarMutationStatus.UNAUTHORIZED;
		}
		if (status == 403) {
			log.warn("GitHub denied star update for {} (status {})", reference.fullName(), status);
			return StarMutationStatus.FORBIDDEN;
		}
		if (status == 404) {
			return StarMutationStatus.NOT_FOUND;
		}
		log.warn("GitHub star update returned {} for {}", status, reference.fullName());
		return StarMutationStatus.ERROR;
	}

	private WatchStatus fetchWatchStatusGraphQL(GitHubRepositoryRef reference, String accessToken) {
		String query = "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){viewerSubscription}}";
		GraphQLOutcome outcome = executeGraphQL(query,
				Map.of("owner", reference.owner(), "name", reference.repo()), accessToken);
		if (!isGraphQLSuccess(outcome)) {
			logGraphQLWatchFailure(outcome, reference, "watch status");
			return WatchStatus.UNKNOWN;
		}
		Map<?, ?> repository = objectField(objectField(outcome.body(), "data"), "repository");
		if (repository == null) {
			return WatchStatus.UNKNOWN;
		}
		Object subscription = repository.get("viewerSubscription");
		if (subscription instanceof String state) {
			return "SUBSCRIBED".equals(state) ? WatchStatus.WATCHING : WatchStatus.NOT_WATCHING;
		}
		return WatchStatus.NOT_WATCHING;
	}

	private WatchMutationStatus updateWatchGraphQL(GitHubRepositoryRef reference, String accessToken,
			boolean watching) {
		String lookupQuery = "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){id}}";
		GraphQLOutcome lookup = executeGraphQL(lookupQuery,
				Map.of("owner", reference.owner(), "name", reference.repo()), accessToken);
		if (!isGraphQLSuccess(lookup)) {
			return mapGraphQLWatchFailure(lookup, reference, "watch lookup");
		}
		Map<?, ?> repository = objectField(objectField(lookup.body(), "data"), "repository");
		Object id = repository == null ? null : repository.get("id");
		if (!(id instanceof String nodeId) || nodeId.isBlank()) {
			log.warn("GitHub GraphQL watch lookup returned no repository id for {}", reference.fullName());
			return WatchMutationStatus.ERROR;
		}
		String mutation = "mutation($input:UpdateSubscriptionInput!){updateSubscription(input:$input){subscribable{... on Repository{viewerSubscription}}}}";
		Map<String, Object> variables = Map.of("input",
				Map.of("subscribableId", nodeId, "state", watching ? "SUBSCRIBED" : "UNSUBSCRIBED"));
		GraphQLOutcome result = executeGraphQL(mutation, variables, accessToken);
		if (!isGraphQLSuccess(result)) {
			return mapGraphQLWatchFailure(result, reference, "watch update");
		}
		Map<?, ?> payload = objectField(objectField(result.body(), "data"), "updateSubscription");
		if (payload == null) {
			log.warn("GitHub GraphQL watch update returned no payload for {}", reference.fullName());
			return WatchMutationStatus.ERROR;
		}
		return watching ? WatchMutationStatus.WATCHING : WatchMutationStatus.NOT_WATCHING;
	}

	private static boolean isGraphQLSuccess(GraphQLOutcome outcome) {
		return outcome.status() == 200 && outcome.errorMessage() == null;
	}

	private static void logGraphQLWatchFailure(GraphQLOutcome outcome, GitHubRepositoryRef reference,
			String action) {
		if (outcome.status() == 200) {
			log.warn("GitHub GraphQL {} failed for {} ({}): {}", action, reference.fullName(),
					outcome.errorType() == null ? "error" : outcome.errorType(),
					outcome.errorMessage() == null ? "unknown error" : outcome.errorMessage());
		}
		else {
			log.warn("GitHub GraphQL {} returned {} for {}{}", action, outcome.status(), reference.fullName(),
					outcome.errorMessage() == null ? "" : ": " + outcome.errorMessage());
		}
	}

	private static WatchMutationStatus mapGraphQLWatchFailure(GraphQLOutcome outcome, GitHubRepositoryRef reference,
			String action) {
		logGraphQLWatchFailure(outcome, reference, action);
		String type = outcome.errorType() == null ? "" : outcome.errorType().toUpperCase(Locale.ROOT);
		String message = outcome.errorMessage() == null ? "" : outcome.errorMessage().toLowerCase(Locale.ROOT);
		if (outcome.status() == 401 || "UNAUTHORIZED".equals(type) || "BAD_CREDENTIALS".equals(type)
				|| "INSUFFICIENT_SCOPES".equals(type)) {
			return WatchMutationStatus.UNAUTHORIZED;
		}
		if (outcome.status() == 404 || "NOT_FOUND".equals(type)
				|| message.contains("could not resolve to a repository")) {
			return WatchMutationStatus.NOT_FOUND;
		}
		if (outcome.status() == 403 || "FORBIDDEN".equals(type) || message.contains("resource not accessible")
				|| message.contains("not accessible") || message.contains("permission")) {
			return WatchMutationStatus.FORBIDDEN;
		}
		return WatchMutationStatus.ERROR;
	}

	private GraphQLOutcome executeGraphQL(String query, Map<String, Object> variables, String accessToken) {
		try {
			return graphqlClient.post()
				.uri(URI.create(graphqlUrl))
				.headers(headers -> {
					headers.setAccept(List.of(MediaType.APPLICATION_JSON));
					headers.set("X-GitHub-Api-Version", API_VERSION);
					headers.set("User-Agent", USER_AGENT);
					headers.setBearerAuth(accessToken.trim());
				})
				.contentType(MediaType.APPLICATION_JSON)
				.body(Map.of("query", query, "variables", variables))
				.exchange((request, response) -> {
					int status = response.getStatusCode().value();
					Map<?, ?> body = null;
					try {
						body = response.bodyTo(Map.class);
					}
					catch (RuntimeException ex) {
						log.debug("Unable to parse GitHub GraphQL response: {}", ex.getMessage());
					}
					return new GraphQLOutcome(status, body, graphQLErrorMessage(body),
							graphQLErrorType(body));
				});
		}
		catch (RuntimeException ex) {
			log.warn("GitHub GraphQL request failed: {}", ex.getMessage());
			return new GraphQLOutcome(0, null, ex.getMessage(), null);
		}
	}

	private static Map<?, ?> objectField(Map<?, ?> map, String key) {
		if (map == null) {
			return null;
		}
		Object value = map.get(key);
		return value instanceof Map<?, ?> child ? child : null;
	}

	private static String graphQLErrorMessage(Map<?, ?> body) {
		Map<?, ?> error = graphQLFirstError(body);
		if (error == null) {
			return null;
		}
		Object message = error.get("message");
		if (message instanceof String text && !text.isBlank()) {
			return text;
		}
		return null;
	}

	private static String graphQLErrorType(Map<?, ?> body) {
		Map<?, ?> error = graphQLFirstError(body);
		if (error == null) {
			return null;
		}
		Object type = error.get("type");
		if (type instanceof String text && !text.isBlank()) {
			return text;
		}
		Object extensions = error.get("extensions");
		if (extensions instanceof Map<?, ?> ext) {
			Object code = ext.get("code");
			if (code instanceof String text && !text.isBlank()) {
				return text;
			}
		}
		return null;
	}

	private static Map<?, ?> graphQLFirstError(Map<?, ?> body) {
		Object errors = body == null ? null : body.get("errors");
		if (errors instanceof List<?> list && !list.isEmpty() && list.get(0) instanceof Map<?, ?> error) {
			return error;
		}
		return null;
	}

	private record GraphQLOutcome(int status, Map<?, ?> body, String errorMessage, String errorType) {
	}

	private static boolean isRedirect(int status) {
		return status == 301 || status == 302 || status == 303 || status == 307 || status == 308;
	}

	/**
	 * Resolve a GitHub API redirect for a renamed/transferred repository to its
	 * current owner/repo reference. The Location may point directly at
	 * {@code /repos/{owner}/{repo}} or at {@code /repositories/{id}}, which requires
	 * fetching the repository to read {@code full_name}.
	 */
	private Optional<GitHubRepositoryRef> resolveRedirect(String location, String bearerToken) {
		if (location == null || location.isBlank()) {
			return Optional.empty();
		}
		URI uri;
		try {
			uri = URI.create(location.trim());
		}
		catch (IllegalArgumentException ex) {
			return Optional.empty();
		}
		String path = uri.getPath() == null ? "" : uri.getPath();
		String[] segments = Arrays.stream(path.split("/")).filter(segment -> !segment.isBlank())
			.toArray(String[]::new);
		if (segments.length >= 3 && "repos".equals(segments[0])) {
			return GitHubRepositoryRef.parse("https://github.com/" + segments[1] + "/" + segments[2]);
		}
		try {
			Map<?, ?> body = restClient.get()
				.uri(uri)
				.headers(headers -> {
					headers.setAccept(List.of(GITHUB_JSON));
					headers.set("X-GitHub-Api-Version", API_VERSION);
					headers.set("User-Agent", USER_AGENT);
					if (bearerToken != null && !bearerToken.isBlank()) {
						headers.setBearerAuth(bearerToken.trim());
					}
				})
				.retrieve()
				.body(Map.class);
			Object fullName = body == null ? null : body.get("full_name");
			if (fullName instanceof String name && !name.isBlank()) {
				return GitHubRepositoryRef.parse("https://github.com/" + name);
			}
		}
		catch (RuntimeException ex) {
			log.warn("Unable to follow GitHub redirect {}: {}", location, ex.getMessage());
		}
		return Optional.empty();
	}

	private record Outcome<T>(T value, String redirectLocation) {

		static <T> Outcome<T> value(T value) {
			return new Outcome<>(value, null);
		}

		static <T> Outcome<T> redirect(String location) {
			return new Outcome<>(null, location);
		}

	}

	private static Long toLong(Object value) {
		return value instanceof Number number ? number.longValue() : null;
	}

}
