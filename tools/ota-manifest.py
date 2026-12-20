#!/usr/bin/env python3
"""Generate ota.json — the live-update manifest the Android app reads.

The app (WebUpdaterPlugin) fetches ota.json from the live site; when
its version is newer than the running web version it downloads every
listed file, verifies each sha256, and swaps the WebView to the new
bundle. No APK needed for web-only changes.

minNativeVersionCode: the oldest APK (versionCode) this web bundle
can run on. Bump it in ota.json by hand when a web release starts
depending on a native change; this script preserves the value.
237 is the first APK that carries the updater itself.
"""
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXCLUDE_DIRS = {".git", ".github", "tools"}
EXCLUDE_FILES = {"ota.json", "README.md", "LICENSE", ".gitignore"}


def main() -> int:
    with open(os.path.join(ROOT, "js", "version.js"), encoding="utf-8") as fh:
        match = re.search(r"app:\s*'([\d.]+)'", fh.read())
    if not match:
        print("version not found in js/version.js", file=sys.stderr)
        return 1
    version = match.group(1)

    min_native = 237
    ota_path = os.path.join(ROOT, "ota.json")
    if os.path.exists(ota_path):
        try:
            with open(ota_path, encoding="utf-8") as fh:
                min_native = int(json.load(fh).get("minNativeVersionCode", min_native))
        except Exception:
            pass

    files = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if d not in EXCLUDE_DIRS)
        for name in sorted(filenames):
            rel = os.path.relpath(os.path.join(dirpath, name), ROOT)
            if rel in EXCLUDE_FILES:
                continue
            full = os.path.join(dirpath, name)
            digest = hashlib.sha256()
            with open(full, "rb") as fh:
                for chunk in iter(lambda: fh.read(65536), b""):
                    digest.update(chunk)
            files.append({
                "path": rel.replace(os.sep, "/"),
                "sha256": digest.hexdigest(),
                "size": os.path.getsize(full),
            })

    manifest = {
        "version": version,
        "minNativeVersionCode": min_native,
        "files": files,
    }
    with open(ota_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=1)
        fh.write("\n")
    print(f"ota.json: v{version}, {len(files)} files, minNative {min_native}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
