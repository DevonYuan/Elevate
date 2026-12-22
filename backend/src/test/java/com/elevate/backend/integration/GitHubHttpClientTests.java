package com.elevate.backend.integration;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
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
			byte[] body = "{\"stargazers_count\":42,\"forks_count\":7,\"full_name\":\"octo/demo\"}"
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

}
