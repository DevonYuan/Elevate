package com.elevate.backend.config;

import com.elevate.backend.auth.GitHubOAuth2UserService;
import com.elevate.backend.auth.MobileAuthService;
import com.elevate.backend.auth.MobileBearerTokenAuthenticationFilter;
import com.elevate.backend.auth.MobileOAuth2FailureHandler;
import com.elevate.backend.auth.MobileOAuth2SuccessHandler;
import com.elevate.backend.auth.MobileSessionLogoutHandler;
import com.elevate.backend.user.UserService;
import java.util.ArrayList;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.HttpStatusEntryPoint;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
public class SecurityConfig {

	@Bean
	SecurityFilterChain securityFilterChain(HttpSecurity http, GitHubOAuth2UserService gitHubOAuth2UserService,
			MobileAuthService mobileAuthService, UserService userService,
			MobileOAuth2SuccessHandler mobileOAuth2SuccessHandler,
			MobileOAuth2FailureHandler mobileOAuth2FailureHandler,
			@Value("${app.frontend-url}") String frontendUrl) throws Exception {
		http.csrf(AbstractHttpConfigurer::disable)
			.cors(Customizer.withDefaults())
			.authorizeHttpRequests(auth -> auth
				.requestMatchers("/actuator/health", "/actuator/info", "/error").permitAll()
				.requestMatchers(HttpMethod.POST, "/api/webhooks/github").permitAll()
				.requestMatchers("/api/auth/mobile/**").permitAll()
				.requestMatchers(HttpMethod.GET, "/api/projects/*/github/star-status",
						"/api/projects/*/github/support-status")
				.authenticated()
				.requestMatchers(HttpMethod.GET, "/api/projects", "/api/projects/**", "/api/users/**", "/api/tags",
						"/api/tags/**")
				.permitAll()
				.requestMatchers(HttpMethod.POST, "/api/projects/*/activity")
				.permitAll()
				.anyRequest().authenticated())
			.oauth2Login(oauth2 -> oauth2
				.userInfoEndpoint(userInfo -> userInfo.userService(gitHubOAuth2UserService))
				.successHandler(mobileOAuth2SuccessHandler)
				.failureHandler(mobileOAuth2FailureHandler))
			.logout(logout -> logout
				.logoutUrl("/api/auth/logout")
				.addLogoutHandler(new MobileSessionLogoutHandler(mobileAuthService))
				.logoutSuccessHandler((request, response, authentication) -> response.setStatus(HttpStatus.NO_CONTENT.value())))
			.exceptionHandling(exceptions -> exceptions
				.authenticationEntryPoint(new HttpStatusEntryPoint(HttpStatus.UNAUTHORIZED)))
			.addFilterBefore(new MobileBearerTokenAuthenticationFilter(mobileAuthService, userService),
					UsernamePasswordAuthenticationFilter.class);
		return http.build();
	}

	@Bean
	CorsConfigurationSource corsConfigurationSource(@Value("${app.frontend-url}") String frontendUrl,
			@Value("${app.cors.allowed-origins:}") String extraOrigins) {
		CorsConfiguration configuration = new CorsConfiguration();
		List<String> origins = new ArrayList<>();
		origins.add(originOf(frontendUrl));
		if (extraOrigins != null) {
			for (String origin : extraOrigins.split(",")) {
				String trimmed = origin.trim();
				if (!trimmed.isEmpty()) {
					String normalized = originOf(trimmed);
					if (!origins.contains(normalized)) {
						origins.add(normalized);
					}
				}
			}
		}
		configuration.setAllowedOrigins(origins);
		configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"));
		configuration.setAllowedHeaders(List.of("Content-Type", "Accept", "X-Requested-With", "Authorization"));
		configuration.setAllowCredentials(true);
		UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
		source.registerCorsConfiguration("/api/**", configuration);
		return source;
	}

	private static String originOf(String url) {
		String trimmed = url.trim();
		while (trimmed.endsWith("/")) {
			trimmed = trimmed.substring(0, trimmed.length() - 1);
		}
		return trimmed;
	}

}
