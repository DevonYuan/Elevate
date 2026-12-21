package com.elevate.backend.auth;

import com.elevate.backend.user.UserService;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Service;

import java.util.Map;

/**
 * Loads the GitHub profile for the signed-in user and keeps the local user record in sync.
 */
@Service
public class GitHubOAuth2UserService extends DefaultOAuth2UserService {

	private final UserService users;

	public GitHubOAuth2UserService(UserService users) {
		this.users = users;
	}

	@Override
	public OAuth2User loadUser(OAuth2UserRequest userRequest) throws OAuth2AuthenticationException {
		OAuth2User oauth2User = super.loadUser(userRequest);
		Map<String, Object> attributes = oauth2User.getAttributes();

		Object rawId = attributes.get("id");
		if (!(rawId instanceof Number id)) {
			throw new OAuth2AuthenticationException("GitHub user response did not include a numeric id");
		}

		users.syncGitHubProfile(
				id.longValue(),
				(String) attributes.get("login"),
				(String) attributes.get("name"),
				(String) attributes.get("html_url"),
				(String) attributes.get("avatar_url"));

		return oauth2User;
	}

}
