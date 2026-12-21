#!/usr/bin/env python3
"""Generate the predefined tag library migration from open software taxonomies.

Sources:
  - OSS Taxonomy (https://github.com/ecosyste-ms/oss-taxonomy) - CC0 1.0
  - Devicon (https://github.com/devicons/devicon) - MIT
  - GitHub Linguist (https://github.com/github-linguist/linguist) - MIT

Usage:
  python3 scripts/generate_tag_library.py
  python3 scripts/generate_tag_library.py --out path/to/new_migration.sql
"""

import argparse
import datetime
import json
import re
import sys
import urllib.request
from pathlib import Path

OSS_TAXONOMY_URL = "https://raw.githubusercontent.com/ecosyste-ms/oss-taxonomy/main/combined-taxonomy.json"
DEVICON_URL = "https://raw.githubusercontent.com/devicons/devicon/master/devicon.json"
LINGUIST_URL = "https://raw.githubusercontent.com/github-linguist/linguist/main/lib/linguist/languages.yml"

NAME_MAX_LENGTH = 50
LABEL_MAX_LENGTH = 120
DESCRIPTION_MAX_LENGTH = 500
SEARCH_TERMS_MAX_LENGTH = 1000

FACET_ORDER = ["domain", "function", "layer", "role", "audience", "technology", "language"]

# Readable labels for common acronyms and technologies whose source names are lowercase slugs.
SPECIAL_LABELS = {
    "ai": "AI",
    "api": "API",
    "apis": "APIs",
    "aws": "AWS",
    "bdd": "BDD",
    "cd": "CD",
    "cdn": "CDN",
    "ci": "CI",
    "cli": "CLI",
    "cmake": "CMake",
    "css": "CSS",
    "csv": "CSV",
    "devops": "DevOps",
    "dns": "DNS",
    "dockerfile": "Dockerfile",
    "dom": "DOM",
    "gcp": "GCP",
    "github": "GitHub",
    "gitlab": "GitLab",
    "graphql": "GraphQL",
    "grpc": "gRPC",
    "html": "HTML",
    "http": "HTTP",
    "https": "HTTPS",
    "iaas": "IaaS",
    "ios": "iOS",
    "jpeg": "JPEG",
    "json": "JSON",
    "jwt": "JWT",
    "llm": "LLM",
    "macos": "macOS",
    "makefile": "Makefile",
    "ml": "ML",
    "mongodb": "MongoDB",
    "mp3": "MP3",
    "mp4": "MP4",
    "mvc": "MVC",
    "mvvm": "MVVM",
    "mysql": "MySQL",
    "nlp": "NLP",
    "node": "Node",
    "nodejs": "Node.js",
    "nosql": "NoSQL",
    "oauth": "OAuth",
    "ocr": "OCR",
    "orm": "ORM",
    "oss": "OSS",
    "paas": "PaaS",
    "pdf": "PDF",
    "php": "PHP",
    "postgresql": "PostgreSQL",
    "rbac": "RBAC",
    "rest": "REST",
    "sdk": "SDK",
    "sql": "SQL",
    "sqlite": "SQLite",
    "sso": "SSO",
    "ssl": "SSL",
    "svg": "SVG",
    "tailwindcss": "Tailwind CSS",
    "tcp": "TCP",
    "tdd": "TDD",
    "tls": "TLS",
    "typescript": "TypeScript",
    "ui": "UI",
    "ux": "UX",
    "vpn": "VPN",
    "wasm": "WASM",
    "webgl": "WebGL",
    "websocket": "WebSocket",
    "xml": "XML",
    "yaml": "YAML",
}


def fetch(url: str) -> str:
    request = urllib.request.Request(url, headers={"User-Agent": "elevate-tag-library-generator"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read().decode("utf-8")


def slugify(name: str) -> str:
    value = name.strip().lower()
    value = value.replace("c++", "cpp")
    value = value.replace("++", "pp")
    value = value.replace("#", "sharp")
    value = value.replace("&", "and")
    value = value.replace("+", "plus")
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-")


def parse_linguist(text: str):
    languages = []
    current = None
    in_aliases = False
    for line in text.splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line[0].isspace():
            match = re.match(r"^(.+?):\s*$", line)
            if match:
                name = match.group(1).strip().strip('"').strip("'")
                current = {"name": name, "type": None, "aliases": []}
                languages.append(current)
                in_aliases = False
            else:
                current = None
            continue
        if current is None:
            continue
        stripped = line.strip()
        if line.startswith("  type:"):
            current["type"] = stripped.split(":", 1)[1].strip()
            in_aliases = False
        elif line.startswith("  aliases:"):
            in_aliases = True
        elif in_aliases and line.startswith("  - "):
            alias = stripped[2:].strip().strip('"').strip("'")
            current["aliases"].append(alias)
        elif line.startswith("  ") and not line.startswith("    "):
            in_aliases = False
    return languages


def pretty_label(raw_name: str, language_labels: dict) -> str:
    lowered = raw_name.strip().lower()
    if lowered in language_labels:
        return language_labels[lowered]
    if lowered in SPECIAL_LABELS:
        return SPECIAL_LABELS[lowered]
    parts = [part for part in re.split(r"[-_\s]+", raw_name.strip()) if part]
    words = []
    for part in parts:
        key = part.lower()
        if key in SPECIAL_LABELS:
            words.append(SPECIAL_LABELS[key])
        elif key in language_labels:
            words.append(language_labels[key])
        else:
            words.append(part[:1].upper() + part[1:])
    return " ".join(words) or raw_name


def sql_string(value) -> str:
    if value is None:
        return "NULL"
    return "'" + str(value).replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--out",
        default=str(
            Path(__file__).resolve().parent.parent
            / "backend/src/main/resources/db/migration/V6__seed_tag_library.sql"
        ),
        help="Path to write the generated SQL migration",
    )
    args = parser.parse_args()

    oss_data = json.loads(fetch(OSS_TAXONOMY_URL))
    devicon_data = json.loads(fetch(DEVICON_URL))
    linguist_languages = parse_linguist(fetch(LINGUIST_URL))

    language_labels = {lang["name"].lower(): lang["name"] for lang in linguist_languages}
    linguist_slugs = {slugify(lang["name"]) for lang in linguist_languages}

    entries = {}

    def add_entry(name, label, facet, description, source, search_terms):
        slug = slugify(name)
        if not slug or len(slug) > NAME_MAX_LENGTH or slug in entries:
            return
        cleaned_terms = sorted(
            {
                str(term).strip().lower()
                for term in search_terms
                if term and str(term).strip()
            }
        )
        entries[slug] = {
            "name": slug,
            "label": (label or name)[:LABEL_MAX_LENGTH],
            "facet": facet,
            "description": (description or "").strip()[:DESCRIPTION_MAX_LENGTH] or None,
            "source": source,
            "search_terms": " ".join(cleaned_terms)[:SEARCH_TERMS_MAX_LENGTH] or None,
        }

    # 1. OSS Taxonomy facets
    for facet in FACET_ORDER:
        terms = oss_data.get(facet)
        if not isinstance(terms, list):
            continue
        for term in terms:
            name = term["name"]
            effective_facet = "language" if facet == "technology" and slugify(name) in linguist_slugs else facet
            search_terms = [name, term.get("description", "")]
            search_terms += term.get("aliases", [])
            search_terms += term.get("tags", [])
            add_entry(
                name,
                pretty_label(name, language_labels),
                effective_facet,
                term.get("description"),
                "oss-taxonomy",
                search_terms,
            )

    # 2. Devicon technologies/frameworks/tools
    for item in devicon_data:
        name = item["name"]
        tags = item.get("tags", [])
        description = "Devicon tags: " + ", ".join(tags) if tags else None
        search_terms = [name] + item.get("altnames", []) + tags
        add_entry(
            name,
            pretty_label(name, language_labels),
            "technology",
            description,
            "devicon",
            search_terms,
        )

    # 3. GitHub Linguist languages
    for language in linguist_languages:
        name = language["name"]
        language_type = language.get("type")
        description = f"{language_type.capitalize()} language" if language_type else None
        search_terms = [name, language_type or ""] + language.get("aliases", [])
        add_entry(name, name, "language", description, "linguist", search_terms)

    ordered = sorted(entries.values(), key=lambda entry: (entry["facet"], entry["label"].lower(), entry["name"]))

    lines = [
        "-- Generated by scripts/generate_tag_library.py. Do not edit by hand.",
        f"-- Generated at: {datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}",
        "-- Sources: OSS Taxonomy (CC0 1.0), Devicon (MIT), GitHub Linguist (MIT).",
        f"-- Total tags: {len(ordered)}",
        "",
    ]

    batch_size = 100
    for start in range(0, len(ordered), batch_size):
        batch = ordered[start : start + batch_size]
        lines.append(
            "INSERT INTO tags (name, label, facet, description, source, search_terms) VALUES"
        )
        value_rows = []
        for entry in batch:
            value_rows.append(
                "("
                + ", ".join(
                    [
                        sql_string(entry["name"]),
                        sql_string(entry["label"]),
                        sql_string(entry["facet"]),
                        sql_string(entry["description"]),
                        sql_string(entry["source"]),
                        sql_string(entry["search_terms"]),
                    ]
                )
                + ")"
            )
        lines.append(",\n".join(value_rows) + "\nON CONFLICT (name) DO NOTHING;")
        lines.append("")

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {len(ordered)} tags to {out_path}")


if __name__ == "__main__":
    sys.exit(main())
