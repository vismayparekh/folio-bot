"""Build FolioBot's search index from public GitHub repositories."""
import argparse
import fnmatch
import json
import os
import re
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

import yaml
from jsonschema import Draft202012Validator, validate
from referencing import Registry, Resource

from source_index import collect

ROOT = Path(__file__).resolve().parents[2]
MAX_INDEX_BYTES = 3_000_000
MAX_DOCUMENT_BYTES = 60_000
SECRET = re.compile(r"gh[pousr]_[A-Za-z0-9_]{20,}|github_pat_[A-Za-z0-9_]{20,}|hf_[A-Za-z0-9]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|\bsk-[A-Za-z0-9_-]{20,}")


def gh(path):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "FolioBot"}
    if token := os.environ.get("GITHUB_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    with urlopen(Request("https://api.github.com" + path, headers=headers), timeout=25) as response:
        return json.load(response)


def redact(text):
    text = re.sub(r"-----BEGIN [^-\n]+PRIVATE KEY-----[\s\S]*?-----END [^-\n]+PRIVATE KEY-----", lambda match: "[redacted]" + "\n" * match[0].count("\n"), text)
    text = re.sub(r"(?im)^([^\n]*(?:api[_ -]?key|secret|password|token)\s*[:=]\s*).+$", r"\1[redacted]", text)
    return SECRET.sub("[redacted]", text)


def chunk(markdown, url):
    markdown = redact(markdown)
    markdown = re.sub(r"<!--[\s\S]*?-->|!\[[^\]]*\]\([^\n]*?\)|<[^>\n]+>", "", markdown)
    heading = "README"
    lines = []
    chunks = []
    anchors = {}

    def flush():
        text = "\n".join(lines).strip()
        if not re.search(r"[A-Za-z]{3}", text):
            return
        source = f"{url}#{anchor}" if anchor else url
        while text:
            cut = text.rfind(" ", 0, 1800) if len(text) > 1800 else len(text)
            cut = cut if cut > 0 else 1800
            chunks.append({"heading": heading, "text": text[:cut], "url": source})
            text = text[cut:].lstrip()

    anchor = ""
    fence = None
    for line in markdown.splitlines():
        if match := re.match(r"^\s*(`{3,}|~{3,})", line):
            if fence is None:
                fence = match[1]
            elif match[1][0] == fence[0] and len(match[1]) >= len(fence):
                fence = None
        match = re.match(r"^#{1,6}\s+(.+?)\s*#*\s*$", line) if fence is None else None
        if match:
            flush()
            lines.clear()
            heading = match[1]
            slug = re.sub(r"[^\w-]", "", heading.lower().replace(" ", "-")).strip("-")
            count = anchors.get(slug, 0)
            anchors[slug] = count + 1
            anchor = quote(f"{slug}-{count}" if count else slug)
        else:
            lines.append(line)
    flush()
    return chunks


def public_repos(owner):
    for page in range(1, 101):
        repos = gh(f"/users/{owner}/repos?type=owner&per_page=100&page={page}")
        yield from (repo for repo in repos if repo.get("visibility") == "public" and not repo["private"])
        if len(repos) < 100:
            return
    raise ValueError("Repository pagination exceeded the ingestion limit")


def readme(owner, repo):
    import base64

    try:
        path = f"/repos/{owner}/{quote(repo)}/readme"
        item = gh(path)
    except HTTPError as error:
        if error.code == 404:
            return "", f"https://github.com/{owner}/{repo}"
        raise
    if item.get("encoding") != "base64" or item.get("size", 0) > MAX_DOCUMENT_BYTES:
        return "", item["html_url"]
    return base64.b64decode(item["content"]).decode("utf-8", errors="replace"), item["html_url"]


def project(owner, repo, markdown, url):
    name = repo["name"]
    chunks = chunk(markdown, url)
    return {
        "repo": name, "url": f"https://github.com/{owner}/{name}",
        "summary": redact(repo.get("description") or "")[:500],
        "stack": sorted({redact(tag) for tag in [repo.get("language"), *repo.get("topics", [])] if tag}),
        "profile": name.lower() == owner.lower(),
        "chunks": chunks,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, default=ROOT / "data/index.json")
    parser.add_argument("--local-profile", type=Path, help="Use a local copy of the public profile README for development")
    parser.add_argument("--repo", action="append", help="Index only these public repository names for development")
    args = parser.parse_args()
    selected = {name.lower() for name in args.repo or []}
    config = yaml.safe_load((ROOT / "folio.config.yaml").read_text())
    index_schema = json.loads((ROOT / "packages/schema/index.json").read_text())
    config_schema = json.loads((ROOT / "packages/schema/config.json").read_text())
    registry = Registry().with_resource("index.json", Resource.from_contents(index_schema))
    Draft202012Validator(config_schema, registry=registry).validate(config)
    owner = config["owner"]["github"]
    rules = config["sources"]
    projects = []
    if args.local_profile:
        projects.append(project(owner, {"name": owner}, args.local_profile.read_text(),
                                f"https://github.com/{owner}/{owner}/blob/main/README.md"))
    else:
        for repo in public_repos(owner):
            name = repo["name"]
            if selected and name.lower() not in selected:
                continue
            if repo["fork"] and not rules["include_forks"]:
                continue
            if not any(fnmatch.fnmatchcase(name, pattern) for pattern in rules["include_repos"]):
                continue
            if any(fnmatch.fnmatchcase(name, pattern) for pattern in rules["exclude_repos"]):
                continue
            if rules.get("index_source", False) and name.lower() != owner.lower():
                item = project(owner, repo, "", "")
                item["chunks"], coverage = collect(gh, owner, repo, redact, chunk)
                if coverage is not None:
                    item["coverage"] = coverage
                projects.append(item)
            else:
                projects.append(project(owner, repo, *readme(owner, name)))

    payload = {"version": 1, "owner": config["owner"], "bot": config["bot"],
               "projects": sorted(projects, key=lambda item: item["repo"].lower())}
    validate(payload, index_schema)
    data = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode()
    if len(data) > MAX_INDEX_BYTES:
        raise ValueError("Index exceeds 3 MB. Narrow the repository allowlist.")
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(data)
    print(f"Indexed {len(projects)} public repositories.")


if __name__ == "__main__":
    main()
