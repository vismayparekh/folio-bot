import base64
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "packages/ingest"))
from build import chunk, redact
from source_index import collect


class SourceIndexTest(unittest.TestCase):
    def test_indexes_public_code_without_readme_and_never_fetches_excluded_paths(self):
        files = {
            "package.json": '{"dependencies": {"express": "^5"}}',
            "src/server.js": 'const secret = "example";\napp.post("/invoices", createInvoice);',
            "tests/server.test.js": 'test("creates invoices", createInvoice);',
            ".env": 'SECRET_TOKEN=never-fetch',
            "vendor/bar.js": 'never_fetch()',
            "src/secret-controller.js": 'never_fetch()',
            "symlink.py": '/private/file',
        }
        revision = "a" * 40
        paths = list(files)
        requests = []

        def github(url):
            requests.append(url)
            if "/commits/" in url:
                return {"sha": revision, "commit": {"tree": {"sha": "tree"}}}
            if "/git/trees/" in url:
                return {"tree": [
                    {"type": "blob", "mode": "120000" if path.startswith("symlink") else "100644",
                     "path": path, "sha": str(i), "size": len(files[path])}
                    for i, path in enumerate(paths)
                ]}
            text = files[paths[int(url.rsplit("/", 1)[1])]]
            return {"encoding": "base64", "size": len(text), "content": base64.b64encode(text.encode()).decode()}

        chunks, coverage = collect(github, "owner", {"name": "project", "default_branch": "main"}, redact, chunk)
        self.assertEqual(coverage["eligible_files"], 3)
        self.assertEqual(len(requests), 5)
        server = next(item for item in chunks if item["path"] == "src/server.js")
        self.assertIn(f"/blob/{revision}/src/server.js#L1-L2", server["url"])
        self.assertIn('app.post("/invoices"', server["text"])
        self.assertIn("[redacted]", server["text"])
        self.assertNotIn('"example"', server["text"])


if __name__ == "__main__":
    unittest.main()
