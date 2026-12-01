#!/usr/bin/env python3
"""Create the graph-enabled blob knowledge source (entity graph) from the deployment outputs.

Usage: infra/create-knowledge-source.py [--dry-run] [--name patents-ks] [--deployment knowledge-graph]
Creation starts ingestion immediately (billable) and the ontology can't be changed afterwards.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse

import common

API_VERSION = "2026-11-01-preview"
ONTOLOGY = Path(__file__).parent / "ontology" / "patent-ontology.jsonld"


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="patents-ks")
    p.add_argument("--graph-name", default="patents")
    p.add_argument("--deployment", default="knowledge-graph")
    p.add_argument("--container", default="documents")
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--skip-existing", action="store_true", help="do nothing if the knowledge source already exists")
    args = p.parse_args()

    out = common.outputs(args.deployment)
    foundry_name = urlparse(out["foundryEndpoint"]).hostname.split(".")[0]
    storage_id = common.storage_id(out)
    model_endpoint = f"https://{foundry_name}.openai.azure.com"

    ontology = json.dumps(json.loads(ONTOLOGY.read_text(encoding="utf-8")), ensure_ascii=False, sort_keys=True, separators=(",", ":"))

    body = {
        "name": args.name,
        "kind": "azureBlob",
        "description": "Japanese patent publications and the patents they cite.",
        "resultsProcessing": "none",
        "azureBlobParameters": {
            "connectionString": f"ResourceId={storage_id}",
            "containerName": args.container,
            "ingestionParameters": {
                "contentExtractionMode": "standard",
                "disableImageVerbalization": True,
                "aiServices": {"uri": out["contentUnderstandingEndpoint"]},
                "chatCompletionModel": {
                    "kind": "azureOpenAI",
                    "azureOpenAIParameters": {"resourceUri": model_endpoint, "deploymentId": "chat", "modelName": "gpt-5.6-luna"},
                },
                "embeddingModel": {
                    "kind": "azureOpenAI",
                    "azureOpenAIParameters": {"resourceUri": model_endpoint, "deploymentId": "embedding", "modelName": "text-embedding-3-small"},
                },
            },
            "graphExtraction": {
                "graphName": args.graph_name,
                "pageDegreeOfParallelism": 2,
                "ontology": {"kind": "inline", "name": "patent-v1", "value": ontology},
            },
        },
    }

    if args.dry_run:
        shown = json.loads(json.dumps(body))
        shown["azureBlobParameters"]["graphExtraction"]["ontology"]["value"] = f"<{len(ontology)} chars>"
        print(json.dumps(shown, indent=2, ensure_ascii=False))
        return

    token = common.token("https://search.azure.com")
    url = f"{out['searchEndpoint']}/knowledgesources('{args.name}')?api-version={API_VERSION}"
    if args.skip_existing and common.request("GET", url, token)[0] == 200:
        print(f"Knowledge source {args.name} already exists; skipping")
        return
    status, text = common.request("PUT", url, token, body)
    print(status)
    print(text)
    if status >= 300:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
