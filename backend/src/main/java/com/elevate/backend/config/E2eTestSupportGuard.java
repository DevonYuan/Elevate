package com.elevate.backend.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Safety interlock for the end-to-end test profile.
 *
 * <p>
 * The {@code e2e} profile points authentication and GitHub integrations at a
 * local fake GitHub server and uses a dedicated local test database. This guard
 * makes that profile impossible to activate accidentally against production
 * infrastructure: startup is refused unless the profile is genuinely an isolated
 * E2E environment (no production profile, loopback-only external endpoints, and
 * a database whose name marks it as a test database).
 *
 * <p>
 * The guard bean only exists when the {@code e2e} profile is active. In normal
 * (including production) profiles it is never created, and neither is
 * {@code application-e2e.yml}.
 */
@Component
@Profile("e2e")
public class E2eTestSupportGuard implements InitializingBean {

	private static final Logger log = LoggerFactory.getLogger(E2eTestSupportGuard.class);

	private static final Set<String> PRODUCTION_PROFILES = Set.of("prod", "production");

	private static final Set<String> LOOPBACK_HOSTS = Set.of("localhost", "127.0.0.1", "[::1]", "::1",
			"0:0:0:0:0:0:0:1");

	private final Environment environment;

	public E2eTestSupportGuard(Environment environment) {
		this.environment = environment;
	}

	@Override
	public void afterPropertiesSet() {
		List<String> violations = new ArrayList<>();
		if (!environment.acceptsProfiles(Profiles.of("e2e"))) {
			violations.add("spring profile 'e2e' is not active");
		}
		for (String profile : environment.getActiveProfiles()) {
			if (PRODUCTION_PROFILES.contains(profile.toLowerCase(Locale.ROOT))) {
				violations.add("production profile '" + profile + "' is active");
			}
		}
		if (!Boolean.parseBoolean(environment.getProperty("app.test-support.enabled", "false"))) {
			violations.add("app.test-support.enabled must be true");
		}

		String datasourceUrl = environment.getProperty("spring.datasource.url", "");
		validateDatasource(datasourceUrl, violations);

		requireLoopbackUri("app.github.api-base-url", environment.getProperty("app.github.api-base-url"), violations);
		requireLoopbackUri("spring.security.oauth2.client.provider.github.authorization-uri",
				environment.getProperty("spring.security.oauth2.client.provider.github.authorization-uri"), violations);
		requireLoopbackUri("spring.security.oauth2.client.provider.github.token-uri",
				environment.getProperty("spring.security.oauth2.client.provider.github.token-uri"), violations);
		requireLoopbackUri("spring.security.oauth2.client.provider.github.user-info-uri",
				environment.getProperty("spring.security.oauth2.client.provider.github.user-info-uri"), violations);
		requireLoopbackUri("app.frontend-url", environment.getProperty("app.frontend-url"), violations);

		String storageUrl = environment.getProperty("app.storage.supabase-url", "");
		if (storageUrl != null && !storageUrl.isBlank()) {
			requireLoopbackUri("app.storage.supabase-url", storageUrl, violations);
		}

		if (!violations.isEmpty()) {
			throw new IllegalStateException(
					"Refusing to start E2E test support because the configuration is not a safe local test "
							+ "environment: " + String.join("; ", violations));
		}
		log.warn("E2E test support enabled: database={} githubApi={} oauthAuthorize={}", datasourceUrl,
				environment.getProperty("app.github.api-base-url"),
				environment.getProperty("spring.security.oauth2.client.provider.github.authorization-uri"));
	}

	private static void validateDatasource(String datasourceUrl, List<String> violations) {
		if (datasourceUrl == null || datasourceUrl.isBlank()) {
			violations.add("spring.datasource.url is missing");
			return;
		}
		if (!datasourceUrl.startsWith("jdbc:")) {
			violations.add("spring.datasource.url must be a JDBC URL");
			return;
		}
		try {
			URI uri = new URI(datasourceUrl.substring("jdbc:".length()));
			requireLoopbackHost("spring.datasource.url", uri, violations);
			String database = uri.getPath() == null ? "" : uri.getPath().replaceFirst("^/+", "");
			String normalized = database.toLowerCase(Locale.ROOT);
			if (!normalized.contains("e2e") && !normalized.contains("test")) {
				violations.add("spring.datasource.url must point to a dedicated test database "
						+ "(name containing 'e2e' or 'test'), got '" + database + "'");
			}
		}
		catch (URISyntaxException ex) {
			violations.add("spring.datasource.url is not a valid JDBC URL");
		}
	}

	private static void requireLoopbackUri(String name, String value, List<String> violations) {
		if (value == null || value.isBlank()) {
			violations.add(name + " is missing");
			return;
		}
		if (value.indexOf('{') >= 0 || value.indexOf('}') >= 0) {
			violations.add(name + " must be an explicit loopback URL in the E2E profile");
			return;
		}
		try {
			requireLoopbackHost(name, new URI(value), violations);
		}
		catch (URISyntaxException ex) {
			violations.add(name + " is not a valid URL");
		}
	}

	private static void requireLoopbackHost(String name, URI uri, List<String> violations) {
		String host = uri.getHost();
		if (host == null || host.isBlank()) {
			violations.add(name + " must include a host");
			return;
		}
		String normalized = host.toLowerCase(Locale.ROOT);
		if (!LOOPBACK_HOSTS.contains(normalized)) {
			violations.add(name + " must point at loopback (localhost/127.0.0.1/[::1]), got host '" + host + "'");
		}
	}

}
