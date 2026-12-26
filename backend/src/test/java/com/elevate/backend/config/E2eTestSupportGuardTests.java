package com.elevate.backend.config;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.mock.env.MockEnvironment;

import java.util.LinkedHashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class E2eTestSupportGuardTests {

	private static Map<String, String> safeProperties() {
		Map<String, String> properties = new LinkedHashMap<>();
		properties.put("app.test-support.enabled", "true");
		properties.put("spring.datasource.url", "jdbc:postgresql://localhost:55432/elevate_e2e");
		properties.put("app.github.api-base-url", "http://127.0.0.1:19090");
		properties.put("spring.security.oauth2.client.provider.github.authorization-uri",
				"http://127.0.0.1:19090/login/oauth/authorize");
		properties.put("spring.security.oauth2.client.provider.github.token-uri",
				"http://127.0.0.1:19090/login/oauth/access_token");
		properties.put("spring.security.oauth2.client.provider.github.user-info-uri",
				"http://127.0.0.1:19090/user");
		properties.put("app.frontend-url", "http://localhost:18081/");
		properties.put("app.storage.supabase-url", "");
		return properties;
	}

	private static MockEnvironment environment(Map<String, String> properties, String... activeProfiles) {
		MockEnvironment environment = new MockEnvironment();
		environment.setActiveProfiles(activeProfiles.length == 0 ? new String[] { "e2e" } : activeProfiles);
		properties.forEach(environment::setProperty);
		return environment;
	}

	private static void assertRefused(MockEnvironment environment, String expectedMessagePart) {
		assertThatThrownBy(() -> new E2eTestSupportGuard(environment).afterPropertiesSet())
			.isInstanceOf(IllegalStateException.class)
			.hasMessageContaining(expectedMessagePart);
	}

	@Test
	void acceptsASafeLocalTestConfiguration() {
		E2eTestSupportGuard guard = new E2eTestSupportGuard(environment(safeProperties()));
		assertThatCode(guard::afterPropertiesSet).doesNotThrowAnyException();
	}

	@Test
	void acceptsBlankStorageUrlAndIpv6Loopback() {
		Map<String, String> properties = safeProperties();
		properties.put("spring.datasource.url", "jdbc:postgresql://[::1]:55432/elevate_test_db");
		properties.put("app.storage.supabase-url", "http://[::1]:19091");
		E2eTestSupportGuard guard = new E2eTestSupportGuard(environment(properties));
		assertThatCode(guard::afterPropertiesSet).doesNotThrowAnyException();
	}

	@Test
	void refusesWhenTestSupportFlagIsDisabled() {
		Map<String, String> properties = safeProperties();
		properties.put("app.test-support.enabled", "false");
		assertRefused(environment(properties), "app.test-support.enabled must be true");
	}

	@Test
	void refusesWhenE2eProfileIsNotActive() {
		assertRefused(environment(safeProperties(), "test"), "spring profile 'e2e' is not active");
	}

	@Test
	void refusesWhenAProductionProfileIsAlsoActive() {
		assertRefused(environment(safeProperties(), "e2e", "prod"), "production profile 'prod' is active");
		assertRefused(environment(safeProperties(), "e2e", "production"), "production profile 'production' is active");
	}

	@Test
	void refusesARemoteDatabaseHost() {
		Map<String, String> properties = safeProperties();
		properties.put("spring.datasource.url", "jdbc:postgresql://db.example.supabase.co:5432/elevate_e2e");
		assertRefused(environment(properties), "spring.datasource.url must point at loopback");
	}

	@Test
	void refusesADatabaseThatIsNotNamedAsATestDatabase() {
		Map<String, String> properties = safeProperties();
		properties.put("spring.datasource.url", "jdbc:postgresql://localhost:5432/elevate");
		assertRefused(environment(properties), "must point to a dedicated test database");
	}

	@Test
	void refusesRealGitHubApiEndpoints() {
		Map<String, String> properties = safeProperties();
		properties.put("app.github.api-base-url", "https://api.github.com");
		assertRefused(environment(properties), "app.github.api-base-url must point at loopback");
	}

	@Test
	void refusesRealGitHubOAuthEndpoints() {
		Map<String, String> properties = safeProperties();
		properties.put("spring.security.oauth2.client.provider.github.authorization-uri",
				"https://github.com/login/oauth/authorize");
		assertRefused(environment(properties),
				"spring.security.oauth2.client.provider.github.authorization-uri must point at loopback");

		Map<String, String> token = safeProperties();
		token.put("spring.security.oauth2.client.provider.github.token-uri",
				"https://github.com/login/oauth/access_token");
		assertRefused(environment(token),
				"spring.security.oauth2.client.provider.github.token-uri must point at loopback");

		Map<String, String> userInfo = safeProperties();
		userInfo.put("spring.security.oauth2.client.provider.github.user-info-uri", "https://api.github.com/user");
		assertRefused(environment(userInfo),
				"spring.security.oauth2.client.provider.github.user-info-uri must point at loopback");
	}

	@Test
	void refusesNonLocalFrontendOrStorageUrls() {
		Map<String, String> frontend = safeProperties();
		frontend.put("app.frontend-url", "https://elevate.example.com/");
		assertRefused(environment(frontend), "app.frontend-url must point at loopback");

		Map<String, String> storage = safeProperties();
		storage.put("app.storage.supabase-url", "https://project.supabase.co");
		assertRefused(environment(storage), "app.storage.supabase-url must point at loopback");
	}

	@Test
	void guardBeanDoesNotExistOutsideTheE2eProfile() {
		Map<String, String> properties = safeProperties();
		new ApplicationContextRunner().withUserConfiguration(E2eTestSupportGuard.class)
			.withPropertyValues(properties.entrySet()
				.stream()
				.map(entry -> entry.getKey() + "=" + entry.getValue())
				.toArray(String[]::new))
			.run(context -> {
				assertThat(context).hasNotFailed();
				assertThat(context).doesNotHaveBean(E2eTestSupportGuard.class);
			});
	}

	@Test
	void guardBeanStartsWhenE2eProfileAndSafeConfigurationAreActive() {
		String[] propertyArray = safeProperties().entrySet()
			.stream()
			.map(entry -> entry.getKey() + "=" + entry.getValue())
			.toArray(String[]::new);
		new ApplicationContextRunner().withUserConfiguration(E2eTestSupportGuard.class)
			.withInitializer(context -> context.getEnvironment().setActiveProfiles("e2e"))
			.withPropertyValues(propertyArray)
			.run(context -> {
				assertThat(context).hasNotFailed();
				assertThat(context).hasSingleBean(E2eTestSupportGuard.class);
			});
	}

	@Test
	void guardBeanRefusesUnsafeConfigurationWhenE2eProfileIsActive() {
		Map<String, String> properties = safeProperties();
		properties.put("app.github.api-base-url", "https://api.github.com");
		String[] propertyArray = properties.entrySet()
			.stream()
			.map(entry -> entry.getKey() + "=" + entry.getValue())
			.toArray(String[]::new);
		new ApplicationContextRunner().withUserConfiguration(E2eTestSupportGuard.class)
			.withInitializer(context -> context.getEnvironment().setActiveProfiles("e2e"))
			.withPropertyValues(propertyArray)
			.run(context -> {
				assertThat(context).hasFailed();
				assertThat(context.getStartupFailure()).hasStackTraceContaining(
						"Refusing to start E2E test support");
			});
	}

}
