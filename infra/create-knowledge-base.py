#!/usr/bin/env python3
"""Create the knowledge base that answers natural-language questions over the entity graph.

Usage: infra/create-knowledge-base.py [--name patents-kb] [--source patents-ks] [--deployment knowledge-graph]
A knowledge base that uses an entity graph must be created new; it can't be enabled on an existing one.
"""
import argparse
import json
from urllib.parse import urlparse

import common

API_VERSION = "2026-11-01-preview"

INSTRUCTIONS = (
    "Use graph_search for entity relationship questions. "
    "Answer the relationship question by traversing the graph, rather than using ordinary text search. "
    "The graph holds patent publications from several countries in Japanese, English and Chinese. "
    "Entity names stay in the language of the source document, and the same patent can appear under several names "
    "(for example 特開2012-51999 and JP 2012-51999 A). "
    "Never restrict patents by number prefix or country, and don't filter by language. "
    "Match names with CONTAINS or case-insensitive comparisons instead of exact equality when the user gives a partial or translated name."
)


def main() -> None:
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="patents-kb")
    p.add_argument("--source", default="patents-ks")
    p.add_argument("--deployment", default="knowledge-graph")
    p.add_argument("--skip-existing", action="store_true", help="do nothing if the knowledge base already exists")
    args = p.parse_args()

    values = common.outputs(args.deployment)
    foundry = urlparse(values["foundryEndpoint"]).hostname.split(".")[0]

    body = {
        "name": args.name,
        "knowledgeSources": [{"name": args.source}],
        "models": [
            {
                "kind": "azureOpenAI",
                "azureOpenAIParameters": {
                    "resourceUri": f"https://{foundry}.openai.azure.com",
                    "deploymentId": "chat",
                    "modelName": "gpt-5.6-luna",
                },
            }
        ],
        "retrievalReasoningEffort": {"kind": "low"},
        "outputMode": "extractiveData",
        "retrievalInstructions": INSTRUCTIONS,
    }

    token = common.token("https://search.azure.com")
    url = f"{values['searchEndpoint']}/knowledgebases('{args.name}')?api-version={API_VERSION}"
    if args.skip_existing and common.request("GET", url, token)[0] == 200:
        print(f"Knowledge base {args.name} already exists; skipping")
        return
    status, text = common.request("PUT", url, token, body)
    print(status)
    print(text)
    if status >= 300:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
