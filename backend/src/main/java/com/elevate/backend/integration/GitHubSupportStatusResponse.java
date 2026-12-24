package com.elevate.backend.integration;

/**
 * Combined GitHub star and watch status for the signed-in member on a project's
 * repository. Each field is {@code null} when it cannot be determined.
 */
public record GitHubSupportStatusResponse(Boolean starred, Boolean watching) {

}
