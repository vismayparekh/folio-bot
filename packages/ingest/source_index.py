"""Select and index public source files without checking out or running code."""
import base64
from collections import Counter
from itertools import islice
import json
from pathlib import PurePosixPath
import re
from urllib.error import HTTPError
from urllib.parse import quote

SKIP_DIRS = {
    "node_modules", "vendor", "dist", "build", "target", "coverage", "venv",
    "migrations", "generated", "datasets", "fixtures", "static", "assets",
    "__pycache__", "third_party", "third-party", "public",
}
MANIFESTS = {
    "package.json", "pyproject.toml", "requirements.txt", "pipfile", "go.mod",
    "cargo.toml", "pom.xml", "build.gradle", "gemfile", "composer.json",
    "dockerfile", "compose.yml", "docker-compose.yml", "makefile",
}
CODE = {
    ".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".vue", ".svelte",
    ".java", ".kt", ".go", ".rs", ".rb", ".php", ".cs", ".cpp", ".c", ".h",
    ".swift", ".scala", ".sql", ".sh", ".ipynb", ".html", ".dart",
}
DOCS = {".md", ".mdx", ".rst", ".adoc"}
RISKY_PATH = re.compile(r"(?:credential|secret|passwd|password|token|keyring|id_rsa|id_ed25519)", re.I)
LINE_LIMIT = 38
CHUNK_LIMIT = 1200
MAX_FILE_BYTES = 65000
MAX_NOTEBOOK_BYTES = 250_000
MAX_FILES = 80
MAX_CHUNKS = 115
MAX_BEHAVIOR_CHUNKS = 8
HANDLER_PATH = re.compile(r"(?:^|/)(?:views?|controllers?|handlers?|serializers?|policies|permissions?|models?|settings|config)(?:[./_-]|$)", re.I)
BEHAVIOR = re.compile(r"deadline|expir|permission|authoriz|authenticat|submission|def perform_create|def create|def post|\.save\(", re.I)
ENFORCEMENT = re.compile(r"^\s*(?:if|elif|return|raise)\b.*(?:deadline|expir|permission|authoriz|authenticat)", re.I | re.M)


def behavior_score(part):
    code = part["text"]
    return len({m[0].lower() for m in BEHAVIOR.finditer(code)}) + 8 * bool(ENFORCEMENT.search(code))


def classify(entry):
    path = PurePosixPath(entry["path"])
    name = path.name.lower()
    if (entry["type"] != "blob" or entry["mode"] not in {"100644", "100755"}
            or not 0 < entry.get("size", 0) <= (MAX_NOTEBOOK_BYTES if path.suffix.lower() == ".ipynb" else MAX_FILE_BYTES)
            or any(part.startswith(".") or part.lower() in SKIP_DIRS or RISKY_PATH.search(part)
                   for part in path.parts)
            or name.endswith((".min.js", ".min.css", ".d.ts", "_pb2.py"))
            or name.startswith(("test_data", "sample_data"))):
        return None
    if name.startswith("readme") and path.suffix.lower() in DOCS:
        return "documentation" if len(path.parts) == 1 else None
    if name in MANIFESTS:
        return "manifest"
    if path.suffix.lower() in DOCS:
        return "documentation" if path.parts[0].lower() in {"docs", "documentation"} else None
    if path.suffix.lower() not in CODE:
        return None
    return "test" if (name.startswith("test_") or ".test." in name or ".spec." in name or
                       any(part.lower() in {"test", "tests", "__tests__"} for part in path.parts[:-1])) else "source"


def rank(entry):
    path = PurePosixPath(entry["path"])
    name = path.stem.lower()
    priority = bool(re.match(r"^(main|app|index|server|manage|cli|routes?|views?|models?|urls?|controllers?|auth|repository|service)(?:$|[_-])", name))
    return (not priority, len(path.parts), str(path).lower(), str(path))


def file_chunks(text, path, url, kind):
    lines = text.splitlines()
    start = 0
    while start < len(lines):
        end = start
        size = 0
        while end < min(start + LINE_LIMIT, len(lines)):
            line_size = len(lines[end]) + 1
            if end > start and size + line_size > CHUNK_LIMIT:
                break
            size += line_size
            end += 1
        excerpt = "\n".join(lines[start:end]).strip()
        if re.search(r"[A-Za-z]{3}", excerpt):
            yield {
                "heading": path, "path": path, "kind": kind,
                "text": excerpt[:CHUNK_LIMIT],
                "url": f"{url}#L{start + 1}-L{end}",
            }
        start = end


def collect(gh, owner, repo, redact, markdown_chunks):
    name = repo["name"]
    base = f"/repos/{owner}/{quote(name)}"
    try:
        commit = gh(f"{base}/commits/{quote(repo['default_branch'], safe='')}")
    except HTTPError as error:
        if error.code == 409:  # Empty repository.
            return [], None
        raise
    sha = commit["sha"]
    tree = gh(f"{base}/git/trees/{commit['commit']['tree']['sha']}?recursive=1")
    groups = {kind: [] for kind in ("documentation", "manifest", "source", "test")}
    for entry in tree["tree"]:
        if kind := classify(entry):
            groups[kind].append(entry)
    for group in groups.values():
        group.sort(key=rank)

    selected = []
    for offset in range(max(map(len, groups.values()))):
        for kind, entries in groups.items():
            if offset < len(entries):
                selected.append((kind, entries[offset]))
        if len(selected) >= MAX_FILES:
            break
    selected = selected[:MAX_FILES]
    file_index = []
    buckets = []
    behavior = []
    primary_readme = None
    for kind, entry in selected:
        path = entry["path"]
        blob = gh(f"{base}/git/blobs/{entry['sha']}")
        notebook = path.lower().endswith(".ipynb")
        max_bytes = MAX_NOTEBOOK_BYTES if notebook else MAX_FILE_BYTES
        if blob.get("encoding") != "base64" or blob.get("size", 0) > max_bytes:
            continue
        content = base64.b64decode(blob["content"])
        if not content or len(content) > max_bytes or b"\x00" in content:
            continue
        try:
            text = content.decode("utf-8-sig")
        except UnicodeError:
            continue
        url = f"https://github.com/{owner}/{name}/blob/{sha}/{quote(path)}"
        if kind == "documentation":
            parts = [{**item, "path": path, "kind": kind} for item in markdown_chunks(text, url)]
            if path.lower().startswith("readme.") and "/" not in path:
                primary_readme = parts
        elif notebook:
            try:
                cells = json.loads(text).get("cells", [])
                source = "\n\n".join("".join(cell.get("source", [])) for cell in cells
                                     if cell.get("cell_type") in {"markdown", "code"})
            except (ValueError, AttributeError, TypeError):
                continue
            parts = [{**part, "url": url} for part in islice(file_chunks(redact(source), path, url, kind), 6)]
        else:
            parts = list(file_chunks(redact(text), path, url, kind))
            if kind == "source" and HANDLER_PATH.search(path):
                ranked = sorted(((behavior_score(part), part) for part in parts),
                                key=lambda item: -item[0])
                behavior.extend((score, part) for score, part in ranked[:3] if score > 0)
        if parts:
            buckets.append(parts[:6])
            file_index.append({"path": path, "url": url, "kind": kind})
    chunks = []
    # Give each selected file a first excerpt before spending space on later sections.
    for offset in range(6):
        for bucket in buckets:
            if offset < len(bucket):
                chunks.append(bucket[offset])
            if len(chunks) >= MAX_CHUNKS:
                break
        if len(chunks) >= MAX_CHUNKS:
            break

    # Reserve extra space for enforcement logic that often appears late in handlers.
    ranked_behavior = sorted(behavior, key=lambda item: -item[0])
    extra = [part for _, part in ranked_behavior if part not in chunks][:MAX_BEHAVIOR_CHUNKS]
    chunks.extend(extra)

    # Keep primary README sections first for overview and setup lookups.
    if primary_readme:
        kept = [part for part in primary_readme[:8] if part not in chunks]
        chunks = kept + chunks
    coverage = {
        "revision": sha, "tree_complete": not tree.get("truncated", False),
        "eligible_files": sum(map(len, groups.values())),
        "files": file_index,
        "top_directories": [directory for directory, _ in Counter(
            entry["path"].split("/", 1)[0] for group in groups.values()
            for entry in group if "/" in entry["path"]
        ).most_common(10)],
    }
    return chunks, coverage
