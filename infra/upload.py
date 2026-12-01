#!/usr/bin/env python3
"""Upload infra/data/<pattern> to the documents container (Entra auth, no account keys).

Usage: infra/upload.py [--deployment knowledge-graph] [--pattern '*.pdf']
The default skips the Markdown copy so the same patent isn't ingested twice. Blobs that already exist
are left alone so re-running doesn't trigger re-ingestion.
"""
import argparse
import mimetypes
from pathlib import Path
from urllib.parse import quote

import common

DATA = Path(__file__).parent / "data"


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--deployment", default="knowledge-graph")
    p.add_argument("--pattern", default="*.pdf")
    p.add_argument("--container", default="documents")
    p.add_argument("--prefix", default="patents")
    args = p.parse_args()

    account = common.outputs(args.deployment)["storageAccount"]
    token = common.token("https://storage.azure.com")
    version = {"x-ms-version": "2023-11-03"}

    for path in sorted(DATA.glob(args.pattern)):
        url = f"https://{account}.blob.core.windows.net/{args.container}/{args.prefix}/{quote(path.name)}"
        if common.request("HEAD", url, token, headers=version)[0] == 200:
            print(f"exists  {path.name}")
            continue
        status, text = common.request(
            "PUT", url, token, data=path.read_bytes(),
            headers={**version, "x-ms-blob-type": "BlockBlob", "Content-Type": mimetypes.guess_type(path.name)[0] or "application/octet-stream"},
        )
        if status >= 300:
            raise SystemExit(f"upload failed for {path.name}: {status} {text}")
        print(f"uploaded {path.name}")


if __name__ == "__main__":
    main()
