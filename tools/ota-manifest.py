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

whatsNew / apk: the update popup reads these from the manifest.
apk = {version, versionCode, url, sizeBytes, sha256, whatsNew} for
the newest published APK; url stays empty until the signed APK is
actually published at a public URL, and the popup only offers
Download when url is set. Both fields are preserved across runs.
The published APK file itself (updates/*.apk) is never part of the
web bundle.
"""
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXCLUDE_DIRS = {".git", ".github", "tools", "updates"}
EXCLUDE_FILES = {"ota.json", "README.md", "LICENSE", ".gitignore"}


def main() -> int:
    with open(os.path.join(ROOT, "js", "version.js"), encoding="utf-8") as fh:
        match = re.search(r"app:\s*'([\d.]+)'", fh.read())
    if not match:
        print("version not found in js/version.js", file=sys.stderr)
        return 1
    version = match.group(1)

    min_native = 237
    whats_new = ""
    apk = {}
    ota_path = os.path.join(ROOT, "ota.json")
    if os.path.exists(ota_path):
        try:
            with open(ota_path, encoding="utf-8") as fh:
                previous = json.load(fh)
            min_native = int(previous.get("minNativeVersionCode", min_native))
            whats_new = previous.get("whatsNew", "") or ""
            apk = previous.get("apk", {}) or {}
        except Exception:
            pass

    files = []
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = sorted(d for d in dirnames if d not in EXCLUDE_DIRS)
        for name in sorted(filenames):
            rel = os.path.relpath(os.path.join(dirpath, name), ROOT)
            if rel in EXCLUDE_FILES or name.endswith(".apk"):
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
        "whatsNew": whats_new,
        "apk": apk,
        "files": files,
    }
    with open(ota_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=1)
        fh.write("\n")
    print(f"ota.json: v{version}, {len(files)} files, minNative {min_native}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
