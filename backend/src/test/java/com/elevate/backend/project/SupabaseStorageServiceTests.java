package com.elevate.backend.project;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class SupabaseStorageServiceTests {

	@Test
	void uploadsDeletesAndBuildsPublicUrl() throws Exception {
		AtomicReference<String> method = new AtomicReference<>();
		AtomicReference<String> authorization = new AtomicReference<>();
		AtomicReference<String> apiKey = new AtomicReference<>();
		AtomicReference<String> contentType = new AtomicReference<>();
		AtomicReference<byte[]> receivedBody = new AtomicReference<>();

		HttpServer server = HttpServer.create(new InetSocketAddress(0), 0);
		server.createContext("/storage/v1/object/project-images/projects/p/img.png", exchange -> {
			method.set(exchange.getRequestMethod());
			authorization.set(exchange.getRequestHeaders().getFirst("Authorization"));
			apiKey.set(exchange.getRequestHeaders().getFirst("apikey"));
			contentType.set(exchange.getRequestHeaders().getFirst("Content-Type"));
			receivedBody.set(exchange.getRequestBody().readAllBytes());
			exchange.sendResponseHeaders(200, -1);
			exchange.close();
		});
		server.start();
		try {
			int port = server.getAddress().getPort();
			SupabaseStorageService service = new SupabaseStorageService("http://localhost:" + port + "/",
					"test-secret", "project-images");

			service.upload("projects/p/img.png", new byte[] { 1, 2, 3 }, "image/png");
			assertThat(method.get()).isEqualTo("POST");
			assertThat(authorization.get()).isEqualTo("Bearer test-secret");
			assertThat(apiKey.get()).isEqualTo("test-secret");
			assertThat(contentType.get()).isEqualTo("image/png");
			assertThat(receivedBody.get()).containsExactly(1, 2, 3);
			assertThat(service.publicUrl("projects/p/img.png")).isEqualTo(
					"http://localhost:" + port + "/storage/v1/object/public/project-images/projects/p/img.png");

			service.delete("projects/p/img.png");
			assertThat(method.get()).isEqualTo("DELETE");
			assertThat(authorization.get()).isEqualTo("Bearer test-secret");
		}
		finally {
			server.stop(0);
		}
	}

}
