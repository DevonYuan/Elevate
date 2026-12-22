package com.elevate.backend.project;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

@Service
public class SupabaseStorageService implements StorageService {

	private static final Logger log = LoggerFactory.getLogger(SupabaseStorageService.class);

	private static final String AUTHORIZATION = "Authorization";

	private static final String API_KEY = "apikey";

	private final RestClient restClient;

	private final String supabaseUrl;

	private final String serviceRoleKey;

	private final String bucket;

	public SupabaseStorageService(@Value("${app.storage.supabase-url:}") String supabaseUrl,
			@Value("${app.storage.service-role-key:}") String serviceRoleKey,
			@Value("${app.storage.bucket:project-images}") String bucket) {
		this.supabaseUrl = trimTrailingSlash(supabaseUrl == null ? "" : supabaseUrl.trim());
		this.serviceRoleKey = serviceRoleKey == null ? "" : serviceRoleKey.trim();
		this.bucket = bucket == null || bucket.isBlank() ? "project-images" : bucket.trim();
		this.restClient = RestClient.builder()
			.baseUrl(this.supabaseUrl.isEmpty() ? "http://localhost" : this.supabaseUrl)
			.build();
	}

	@Override
	public void upload(String path, byte[] data, String contentType) {
		requireConfigured();
		try {
			restClient.post()
				.uri(objectEndpoint(path))
				.header(AUTHORIZATION, "Bearer " + serviceRoleKey)
				.header(API_KEY, serviceRoleKey)
				.header("x-upsert", "false")
				.contentType(MediaType.parseMediaType(contentType))
				.body(data)
				.retrieve()
				.toBodilessEntity();
		}
		catch (RestClientException ex) {
			throw new IllegalStateException("Failed to upload image to Supabase Storage", ex);
		}
	}

	@Override
	public void delete(String path) {
		if (!isConfigured()) {
			log.warn("Supabase Storage is not configured; skipping deletion of {}", path);
			return;
		}
		try {
			restClient.delete()
				.uri(objectEndpoint(path))
				.header(AUTHORIZATION, "Bearer " + serviceRoleKey)
				.header(API_KEY, serviceRoleKey)
				.retrieve()
				.toBodilessEntity();
		}
		catch (RestClientException ex) {
			log.warn("Unable to delete object {} from Supabase Storage: {}", path, ex.getMessage());
		}
	}

	@Override
	public String publicUrl(String path) {
		requireConfigured();
		return supabaseUrl + "/storage/v1/object/public/" + bucket + "/" + path;
	}

	private String objectEndpoint(String path) {
		return "/storage/v1/object/" + bucket + "/" + path;
	}

	private boolean isConfigured() {
		return !supabaseUrl.isEmpty() && !serviceRoleKey.isEmpty();
	}

	private void requireConfigured() {
		if (!isConfigured()) {
			throw new IllegalStateException("Supabase Storage is not configured");
		}
	}

	private static String trimTrailingSlash(String value) {
		String trimmed = value;
		while (trimmed.endsWith("/")) {
			trimmed = trimmed.substring(0, trimmed.length() - 1);
		}
		return trimmed;
	}

}
