package com.elevate.backend.project;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Basic content moderation for project submissions. Rejects clearly abusive
 * language and obvious spam patterns before a project is stored. This is a
 * lightweight first line of defense, not a replacement for community reporting.
 */
@Component
public class ProjectContentModeration {

	public static final int MAX_LINKS = 3;

	private static final List<String> BLOCKED_TERMS = List.of("fuck", "shit", "bitch", "asshole", "bastard",
			"cunt", "dick", "slut", "whore", "nigger", "nigga", "faggot", "retard", "kike", "spic", "chink",
			"tranny");

	private static final Pattern BLOCKED_PATTERN = Pattern.compile("\\b(" + String.join("|", BLOCKED_TERMS) + ")\\b",
			Pattern.CASE_INSENSITIVE);

	private static final Pattern URL_PATTERN = Pattern.compile("https?://\\S+|www\\.\\S+", Pattern.CASE_INSENSITIVE);

	private static final Pattern LONG_REPEAT_PATTERN = Pattern.compile("(.)\\1{11,}");

	private static final Pattern CONTROL_PATTERN = Pattern.compile("[\\p{Cntrl}&&[^\\r\\n\\t]]");

	private static final Pattern ZERO_WIDTH_PATTERN = Pattern.compile("[\\u200B-\\u200D\\uFEFF]");

	public void validate(String title, String description) {
		String raw = (title == null ? "" : title) + "\n" + (description == null ? "" : description);
		String text = ZERO_WIDTH_PATTERN.matcher(raw).replaceAll("");

		if (CONTROL_PATTERN.matcher(text).find()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Project text contains unsupported control characters");
		}
		if (BLOCKED_PATTERN.matcher(text.toLowerCase(Locale.ROOT)).find()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Project text contains language that is not allowed");
		}
		if (LONG_REPEAT_PATTERN.matcher(text).find()) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
					"Project text contains repeated character spam");
		}
		int links = 0;
		Matcher urls = URL_PATTERN.matcher(text);
		while (urls.find()) {
			links++;
		}
		if (links > MAX_LINKS) {
			throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Project text contains too many links");
		}
	}

}
