"""Shared helpers for the infra scripts.

Inside an `azd` hook the Bicep outputs are exported as environment variables and azd is the logged-in CLI.
Run by hand, the scripts fall back to `az` and to the outputs of an existing subscription deployment.
"""
from __future__ import annotations

import json
import os
import subprocess
import time
import urllib.error
import urllib.request

OUTPUT_KEYS = ("resourceGroup", "storageAccount", "searchEndpoint", "foundryEndpoint", "contentUnderstandingEndpoint")


def run(*cmd: str) -> str:
    return subprocess.run(cmd, check=True, capture_output=True, text=True).stdout.strip()


def in_azd() -> bool:
    return "AZURE_ENV_NAME" in os.environ and all(k in os.environ for k in OUTPUT_KEYS)


def outputs(deployment: str) -> dict:
    if in_azd():
        return {k: os.environ[k] for k in OUTPUT_KEYS}
    raw = json.loads(run("az", "deployment", "sub", "show", "-n", deployment, "--query", "properties.outputs", "-o", "json"))
    return {k: v["value"] for k, v in raw.items()}


def token(resource: str) -> str:
    if in_azd():
        return json.loads(run("azd", "auth", "token", "--scope", f"{resource}/.default", "--output", "json"))["token"]
    return run("az", "account", "get-access-token", "--resource", resource, "--query", "accessToken", "-o", "tsv")


def subscription_id() -> str:
    return os.environ.get("AZURE_SUBSCRIPTION_ID") or run("az", "account", "show", "--query", "id", "-o", "tsv")


def storage_id(out: dict) -> str:
    return (
        f"/subscriptions/{subscription_id()}/resourceGroups/{out['resourceGroup']}"
        f"/providers/Microsoft.Storage/storageAccounts/{out['storageAccount']}"
    )


def request(method: str, url: str, bearer: str, body: dict | None = None, headers: dict | None = None, data: bytes | None = None) -> tuple[int, str]:
    if body is not None:
        data = json.dumps(body).encode("utf-8")
    # Fresh role assignments (made by `azd provision`) can take a few minutes to propagate.
    attempts = 8 if in_azd() else 1
    for attempt in range(attempts):
        req = urllib.request.Request(
            url,
            data=data,
            method=method,
            headers={"Authorization": f"Bearer {bearer}", "Content-Type": "application/json", **(headers or {})},
        )
        try:
            with urllib.request.urlopen(req) as res:
                return res.status, res.read().decode("utf-8")
        except urllib.error.HTTPError as e:
            if e.code != 403 or attempt == attempts - 1:
                return e.code, e.read().decode("utf-8")
            print(f"403 from {method} {url.split('?')[0]}; waiting for role propagation...", flush=True)
            time.sleep(30)
    raise AssertionError("unreachable")
