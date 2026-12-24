package com.elevate.backend.integration;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class GitHubHttpClientTests {

	private HttpServer startServer() throws IOException {
		HttpServer server = HttpServer.create(new InetSocketAddress(0), 0);
		server.start();
		return server;
	}

	private static String baseUrl(HttpServer server) {
		return "http://localhost:" + server.getAddress().getPort();
	}

	@Test
	void fetchesRepositoryStatsWithGitHubHeaders() throws Exception {
		AtomicReference<String> path = new AtomicReference<>();
		AtomicReference<String> accept = new AtomicReference<>();
		AtomicReference<String> apiVersion = new AtomicReference<>();
		AtomicReference<String> userAgent = new AtomicReference<>();
		AtomicReference<String> authorization = new AtomicReference<>();
		AtomicReference<String> ifNoneMatch = new AtomicReference<>();

		HttpServer server = startServer();
		server.createContext("/repos/octo/demo", exchange -> {
			path.set(exchange.getRequestURI().getPath());
			accept.set(exchange.getRequestHeaders().getFirst("Accept"));
			apiVersion.set(exchange.getRequestHeaders().getFirst("X-GitHub-Api-Version"));
			userAgent.set(exchange.getRequestHeaders().getFirst("User-Agent"));
			authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
			ifNoneMatch.set(exchange.getRequestHeaders().getFirst("If-None-Match"));
			byte[] body = "{\"stargazers_count\":42,\"forks_count\":7,\"subscribers_count\":5,\"full_name\":\"octo/demo\"}"
				.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.getResponseHeaders().add("ETag", "\"etag-1\"");
			exchange.sendResponseHeaders(200, body.length);
			exchange.getResponseBody().write(body);
			exchange.close();
		});
		try {
			GitHubHttpClient client = new GitHubHttpClient(baseUrl(server), "secret-token",
					Duration.ofSeconds(2), Duration.ofSeconds(2));

			GitHubClient.FetchResult result = client.fetchRepository(new GitHubRepositoryRef("octo", "demo"),
					"\"old-etag\"");

			assertThat(result.status()).isEqualTo(GitHubClient.FetchStatus.OK);
			assertThat(result.stars()).isEqualTo(42);
			assertThat(result.forks()).isEqualTo(7);
			assertThat(result.watchers()).isEqualTo(5);
			assertThat(result.etag()).isEqualTo("\"etag-1\"");
			assertThat(path.get()).isEqualTo("/repos/octo/demo");
			assertThat(accept.get()).contains("application/vnd.github+json");
			assertThat(apiVersion.get()).isEqualTo("2022-11-28");
			assertThat(userAgent.get()).isEqualTo("elevate-backend");
			assertThat(authorization.get()).isEqualTo("Bearer secret-token");
			assertThat(ifNoneMatch.get()).isEqualTo("\"old-etag\"");
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void mapsNotModifiedNotFoundAndErrors() throws Exception {
		AtomicReference<String> authorization = new AtomicReference<>();
		HttpServer server = startServer();
		server.createContext("/repos/octo/", exchange -> {
			authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
			String path = exchange.getRequestURI().getPath();
			if (path.endsWith("/unchanged")) {
				exchange.sendResponseHeaders(304, -1);
			}
			else if (path.endsWith("/missing")) {
				exchange.sendResponseHeaders(404, -1);
			}
			else if (path.endsWith("/limited")) {
				exchange.sendResponseHeaders(403, -1);
			}
			else if (path.endsWith("/bad-json")) {
				byte[] body = "{not json".getBytes(StandardCharsets.UTF_8);
				exchange.sendResponseHeaders(200, body.length);
				exchange.getResponseBody().write(body);
			}
			else if (path.endsWith("/incomplete")) {
				byte[] body = "{\"full_name\":\"octo/incomplete\"}".getBytes(StandardCharsets.UTF_8);
				exchange.sendResponseHeaders(200, body.length);
				exchange.getResponseBody().write(body);
			}
			exchange.close();
		});
		try {
			GitHubHttpClient client = new GitHubHttpClient(baseUrl(server), "",
					Duration.ofSeconds(2), Duration.ofSeconds(2));

			assertThat(client.fetchRepository(new GitHubRepositoryRef("octo", "unchanged"), null).status())
				.isEqualTo(GitHubClient.FetchStatus.NOT_MODIFIED);
			assertThat(client.fetchRepository(new GitHubRepositoryRef("octo", "missing"), null).status())
				.isEqualTo(GitHubClient.FetchStatus.NOT_FOUND);
			assertThat(client.fetchRepository(new GitHubRepositoryRef("octo", "limited"), null).status())
				.isEqualTo(GitHubClient.FetchStatus.ERROR);
			assertThat(client.fetchRepository(new GitHubRepositoryRef("octo", "bad-json"), null).status())
				.isEqualTo(GitHubClient.FetchStatus.ERROR);
			assertThat(client.fetchRepository(new GitHubRepositoryRef("octo", "incomplete"), null).status())
				.isEqualTo(GitHubClient.FetchStatus.ERROR);
			assertThat(authorization.get()).isNull();
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void returnsErrorWhenServerIsUnreachable() throws Exception {
		int closedPort;
		try (ServerSocket socket = new ServerSocket(0)) {
			closedPort = socket.getLocalPort();
		}
		GitHubHttpClient client = new GitHubHttpClient("http://localhost:" + closedPort, "",
				Duration.ofMillis(500), Duration.ofMillis(500));

		GitHubClient.FetchResult result = client.fetchRepository(new GitHubRepositoryRef("octo", "demo"), null);

		assertThat(result.status()).isEqualTo(GitHubClient.FetchStatus.ERROR);
	}
	@Test
	void fetchesStarStatusForSignedInUser() throws Exception {
		AtomicReference<String> authorization = new AtomicReference<>();
		AtomicReference<String> accept = new AtomicReference<>();
		AtomicReference<String> userAgent = new AtomicReference<>();
		AtomicInteger requests = new AtomicInteger();

		HttpServer server = startServer();
		server.createContext("/user/starred/octo/", exchange -> {
			requests.incrementAndGet();
			authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
			accept.set(exchange.getRequestHeaders().getFirst("Accept"));
			userAgent.set(exchange.getRequestHeaders().getFirst("User-Agent"));
			String path = exchange.getRequestURI().getPath();
			if (path.endsWith("/starred-repo")) {
				exchange.sendResponseHeaders(204, -1);
			}
			else if (path.endsWith("/unstarred-repo")) {
				exchange.sendResponseHeaders(404, -1);
			}
			else {
				exchange.sendResponseHeaders(403, -1);
			}
			exchange.close();
		});
		try {
			GitHubHttpClient client = new GitHubHttpClient(baseUrl(server), "server-token", Duration.ofSeconds(2),
					Duration.ofSeconds(2));

			assertThat(client.fetchStarStatus(new GitHubRepositoryRef("octo", "starred-repo"), "user-token"))
				.isEqualTo(GitHubClient.StarStatus.STARRED);
			assertThat(authorization.get()).isEqualTo("Bearer user-token");
			assertThat(accept.get()).contains("application/vnd.github+json");
			assertThat(userAgent.get()).isEqualTo("elevate-backend");

			assertThat(client.fetchStarStatus(new GitHubRepositoryRef("octo", "unstarred-repo"), "user-token"))
				.isEqualTo(GitHubClient.StarStatus.NOT_STARRED);
			assertThat(client.fetchStarStatus(new GitHubRepositoryRef("octo", "limited-repo"), "user-token"))
				.isEqualTo(GitHubClient.StarStatus.UNKNOWN);

			int before = requests.get();
			assertThat(client.fetchStarStatus(new GitHubRepositoryRef("octo", "starred-repo"), null))
				.isEqualTo(GitHubClient.StarStatus.UNKNOWN);
			assertThat(client.fetchStarStatus(new GitHubRepositoryRef("octo", "starred-repo"), "  "))
				.isEqualTo(GitHubClient.StarStatus.UNKNOWN);
			assertThat(requests.get()).isEqualTo(before);
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void starsAndUnstarsRepositoryForSignedInUser() throws Exception {
		AtomicReference<String> method = new AtomicReference<>();
		AtomicReference<String> path = new AtomicReference<>();
		AtomicReference<String> authorization = new AtomicReference<>();
		AtomicReference<String> contentLength = new AtomicReference<>();
		AtomicInteger requests = new AtomicInteger();

		HttpServer server = startServer();
		server.createContext("/user/starred/octo/", exchange -> {
			requests.incrementAndGet();
			method.set(exchange.getRequestMethod());
			path.set(exchange.getRequestURI().getPath());
			authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
			contentLength.set(exchange.getRequestHeaders().getFirst("Content-Length"));
			String requestPath = exchange.getRequestURI().getPath();
			if (requestPath.endsWith("/denied")) {
				exchange.sendResponseHeaders(403, -1);
			}
			else if (requestPath.endsWith("/missing")) {
				exchange.sendResponseHeaders(404, -1);
			}
			else if (requestPath.endsWith("/expired")) {
				exchange.sendResponseHeaders(401, -1);
			}
			else if (requestPath.endsWith("/broken")) {
				exchange.sendResponseHeaders(500, -1);
			}
			else {
				exchange.sendResponseHeaders(204, -1);
			}
			exchange.close();
		});
		try {
			GitHubHttpClient client = new GitHubHttpClient(baseUrl(server), "server-token", Duration.ofSeconds(2),
					Duration.ofSeconds(2));

			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "demo"), "user-token", true))
				.isEqualTo(GitHubClient.StarMutationStatus.STARRED);
			assertThat(method.get()).isEqualTo("PUT");
			assertThat(path.get()).isEqualTo("/user/starred/octo/demo");
			assertThat(authorization.get()).isEqualTo("Bearer user-token");
			assertThat(contentLength.get()).isEqualTo("0");

			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "demo"), "user-token", false))
				.isEqualTo(GitHubClient.StarMutationStatus.UNSTARRED);
			assertThat(method.get()).isEqualTo("DELETE");

			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "denied"), "user-token", true))
				.isEqualTo(GitHubClient.StarMutationStatus.FORBIDDEN);
			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "missing"), "user-token", true))
				.isEqualTo(GitHubClient.StarMutationStatus.NOT_FOUND);
			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "expired"), "user-token", true))
				.isEqualTo(GitHubClient.StarMutationStatus.UNAUTHORIZED);
			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "broken"), "user-token", true))
				.isEqualTo(GitHubClient.StarMutationStatus.ERROR);

			int before = requests.get();
			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "demo"), null, true))
				.isEqualTo(GitHubClient.StarMutationStatus.UNAUTHORIZED);
			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "demo"), "  ", true))
				.isEqualTo(GitHubClient.StarMutationStatus.UNAUTHORIZED);
			assertThat(requests.get()).isEqualTo(before);
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void mapsGraphQLWatchFailures() throws Exception {
		AtomicInteger requests = new AtomicInteger();

		HttpServer server = startServer();
		server.createContext("/graphql", exchange -> {
			requests.incrementAndGet();
			String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
			int status = 200;
			String responseJson;
			if (body.contains("updateSubscription")) {
				if (body.contains("R_denied")) {
					responseJson = "{\"errors\":[{\"type\":\"FORBIDDEN\",\"message\":\"Resource not accessible by integration\"}]}";
				}
				else if (body.contains("R_missing")) {
					responseJson = "{\"errors\":[{\"type\":\"NOT_FOUND\",\"message\":\"Could not resolve to a node with the global id of 'R_missing'.\"}]}";
				}
				else {
					responseJson = "{\"data\":{\"updateSubscription\":{\"subscribable\":{\"viewerSubscription\":\"SUBSCRIBED\"}}}}";
				}
			}
			else if (body.contains("){id}}")) {
				if (body.contains("\"name\":\"watch-missing\"")) {
					responseJson = "{\"data\":{\"repository\":null},\"errors\":[{\"type\":\"NOT_FOUND\",\"message\":\"Could not resolve to a Repository with the name 'octo/watch-missing'.\"}]}";
				}
				else if (body.contains("\"name\":\"watch-denied\"")) {
					responseJson = "{\"errors\":[{\"type\":\"FORBIDDEN\",\"message\":\"Resource not accessible by integration\"}]}";
				}
				else if (body.contains("\"name\":\"watch-expired\"")) {
					status = 401;
					responseJson = "{\"message\":\"Bad credentials\"}";
				}
				else if (body.contains("\"name\":\"watch-broken\"")) {
					status = 500;
					responseJson = "{\"message\":\"Server error\"}";
				}
				else if (body.contains("\"name\":\"watch-update-denied\"")) {
					responseJson = "{\"data\":{\"repository\":{\"id\":\"R_denied\"}}}";
				}
				else if (body.contains("\"name\":\"watch-update-missing\"")) {
					responseJson = "{\"data\":{\"repository\":{\"id\":\"R_missing\"}}}";
				}
				else {
					responseJson = "{\"data\":{\"repository\":{\"id\":\"R_123\"}}}";
				}
			}
			else if (body.contains("\"name\":\"watch-denied\"")
					|| body.contains("\"name\":\"watch-update-denied\"")) {
				responseJson = "{\"errors\":[{\"type\":\"FORBIDDEN\",\"message\":\"Resource not accessible by integration\"}]}";
			}
			else if (body.contains("\"name\":\"watch-not-watching\"")) {
				responseJson = "{\"data\":{\"repository\":{\"viewerSubscription\":\"UNSUBSCRIBED\"}}}";
			}
			else {
				responseJson = "{\"data\":{\"repository\":{\"viewerSubscription\":\"SUBSCRIBED\"}}}";
			}
			byte[] bytes = responseJson.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(status, bytes.length);
			exchange.getResponseBody().write(bytes);
			exchange.close();
		});
		try {
			GitHubHttpClient client = new GitHubHttpClient(baseUrl(server), "server-token", Duration.ofSeconds(2),
					Duration.ofSeconds(2));

			assertThat(client.fetchWatchStatus(new GitHubRepositoryRef("octo", "watch-repo"), "user-token"))
				.isEqualTo(GitHubClient.WatchStatus.WATCHING);
			assertThat(client.fetchWatchStatus(new GitHubRepositoryRef("octo", "watch-not-watching"), "user-token"))
				.isEqualTo(GitHubClient.WatchStatus.NOT_WATCHING);
			assertThat(client.fetchWatchStatus(new GitHubRepositoryRef("octo", "watch-denied"), "user-token"))
				.isEqualTo(GitHubClient.WatchStatus.UNKNOWN);

			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-repo"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.WATCHING);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-repo"), "user-token", false))
				.isEqualTo(GitHubClient.WatchMutationStatus.NOT_WATCHING);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-denied"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.FORBIDDEN);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-update-denied"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.FORBIDDEN);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-missing"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.NOT_FOUND);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-update-missing"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.NOT_FOUND);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-expired"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.UNAUTHORIZED);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-broken"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.ERROR);

			int before = requests.get();
			assertThat(client.fetchWatchStatus(new GitHubRepositoryRef("octo", "watch-repo"), null))
				.isEqualTo(GitHubClient.WatchStatus.UNKNOWN);
			assertThat(client.fetchWatchStatus(new GitHubRepositoryRef("octo", "watch-repo"), "  "))
				.isEqualTo(GitHubClient.WatchStatus.UNKNOWN);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-repo"), null, true))
				.isEqualTo(GitHubClient.WatchMutationStatus.UNAUTHORIZED);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "watch-repo"), "  ", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.UNAUTHORIZED);
			assertThat(requests.get()).isEqualTo(before);
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void usesGraphQLForWatchStatusAndUpdates() throws Exception {
		AtomicReference<String> authorization = new AtomicReference<>();
		AtomicReference<String> contentType = new AtomicReference<>();
		AtomicReference<String> requestBody = new AtomicReference<>();
		AtomicInteger requests = new AtomicInteger();

		HttpServer server = startServer();
		server.createContext("/graphql", exchange -> {
			requests.incrementAndGet();
			authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
			contentType.set(exchange.getRequestHeaders().getFirst("Content-Type"));
			String body = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
			requestBody.set(body);
			String responseJson;
			if (body.contains("updateSubscription")) {
				responseJson = "{\"data\":{\"updateSubscription\":{\"subscribable\":{\"viewerSubscription\":\"SUBSCRIBED\"}}}}";
			}
			else if (body.contains("){id}}")) {
				responseJson = "{\"data\":{\"repository\":{\"id\":\"R_123\"}}}";
			}
			else {
				responseJson = "{\"data\":{\"repository\":{\"viewerSubscription\":\"SUBSCRIBED\"}}}";
			}
			byte[] bytes = responseJson.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(200, bytes.length);
			exchange.getResponseBody().write(bytes);
			exchange.close();
		});
		try {
			GitHubHttpClient client = new GitHubHttpClient(baseUrl(server), "server-token", Duration.ofSeconds(2),
					Duration.ofSeconds(2));

			assertThat(client.fetchWatchStatus(new GitHubRepositoryRef("octo", "demo"), "user-token"))
				.isEqualTo(GitHubClient.WatchStatus.WATCHING);
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "demo"), "user-token", true))
				.isEqualTo(GitHubClient.WatchMutationStatus.WATCHING);
			assertThat(requestBody.get()).contains("SUBSCRIBED").contains("R_123");
			assertThat(client.updateWatch(new GitHubRepositoryRef("octo", "demo"), "user-token", false))
				.isEqualTo(GitHubClient.WatchMutationStatus.NOT_WATCHING);
			assertThat(requestBody.get()).contains("UNSUBSCRIBED");

			assertThat(authorization.get()).isEqualTo("Bearer user-token");
			assertThat(contentType.get()).contains("application/json");
			assertThat(requests.get()).isEqualTo(5);
		}
		finally {
			server.stop(0);
		}
	}

	@Test
	void followsRedirectsForRenamedRepositories() throws Exception {
		AtomicReference<String> starredPath = new AtomicReference<>();
		AtomicReference<String> starredMethod = new AtomicReference<>();
		HttpServer server = startServer();
		String base = baseUrl(server);
		server.createContext("/repos/octo/old", exchange -> {
			exchange.getResponseHeaders().add("Location", base + "/repos/new-owner/new-repo");
			exchange.sendResponseHeaders(301, -1);
			exchange.close();
		});
		server.createContext("/repos/new-owner/new-repo", exchange -> {
			byte[] body = "{\"stargazers_count\":9,\"forks_count\":2,\"subscribers_count\":4,\"full_name\":\"new-owner/new-repo\"}"
				.getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(200, body.length);
			exchange.getResponseBody().write(body);
			exchange.close();
		});
		server.createContext("/repositories/42", exchange -> {
			byte[] body = "{\"full_name\":\"new-owner/new-repo\"}".getBytes(StandardCharsets.UTF_8);
			exchange.getResponseHeaders().add("Content-Type", "application/json");
			exchange.sendResponseHeaders(200, body.length);
			exchange.getResponseBody().write(body);
			exchange.close();
		});
		server.createContext("/user/starred/octo/old", exchange -> {
			exchange.getResponseHeaders().add("Location", base + "/repositories/42");
			exchange.sendResponseHeaders(301, -1);
			exchange.close();
		});
		server.createContext("/user/starred/new-owner/new-repo", exchange -> {
			starredPath.set(exchange.getRequestURI().getPath());
			starredMethod.set(exchange.getRequestMethod());
			exchange.sendResponseHeaders(204, -1);
			exchange.close();
		});
		try {
			GitHubHttpClient client = new GitHubHttpClient(base, "server-token", Duration.ofSeconds(2),
					Duration.ofSeconds(2));

			GitHubClient.FetchResult stats = client.fetchRepository(new GitHubRepositoryRef("octo", "old"), null);
			assertThat(stats.status()).isEqualTo(GitHubClient.FetchStatus.OK);
			assertThat(stats.stars()).isEqualTo(9);
			assertThat(stats.watchers()).isEqualTo(4);
			assertThat(client.checkRepository(new GitHubRepositoryRef("octo", "old")))
				.isEqualTo(GitHubClient.RepositoryAvailability.AVAILABLE);

			assertThat(client.updateStar(new GitHubRepositoryRef("octo", "old"), "user-token", true))
				.isEqualTo(GitHubClient.StarMutationStatus.STARRED);
			assertThat(starredPath.get()).isEqualTo("/user/starred/new-owner/new-repo");
			assertThat(starredMethod.get()).isEqualTo("PUT");
		}
		finally {
			server.stop(0);
		}
	}

}
