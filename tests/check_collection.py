import json
import re
import sys
from pathlib import Path

from jsonschema import Draft4Validator, Draft202012Validator, FormatChecker

ROOT = Path(__file__).resolve().parents[1]
POSTMAN = ROOT / "postman"


def load(path):
    return json.loads(Path(path).read_text())


def check_examples(collection, spec):
    covered = set()
    failures = []
    for folder in collection["item"]:
        for item in folder["item"]:
            request = item["request"]
            parts = [re.sub(r"\{\{(\w+)\}\}", r"{\1}", part) for part in request["url"]["path"]]
            parts = ["{accountId}" if part in {"{confirmedWriteAccountId}", "{tradingAccountId}"} else part for part in parts]
            route = "/" + "/".join(parts)
            method = request["method"].lower()
            covered.add((route, method))
            operation = spec["paths"][route][method]
            for response in item["response"]:
                schema = operation["responses"][str(response["code"])].get("content", {}).get("application/json", {}).get("schema")
                if schema is not None:
                    validator = Draft202012Validator({**schema, "components": spec["components"]}, format_checker=FormatChecker())
                    errors = list(validator.iter_errors(json.loads(response["body"])))
                    failures.extend(f"{item['name']}: {error.json_path} {error.message}" for error in errors)
    if failures:
        raise ValueError("\n".join(failures))
    public = {(path, method) for path, operations in spec["paths"].items() if path.startswith("/v1/")
              for method, operation in operations.items()
              if isinstance(operation, dict) and any("bearerAuth" in auth for auth in operation.get("security", []))}
    assert covered == public, (covered - public, public - covered)
    request_schema = spec["components"]["schemas"]["BacktestRequest"]
    Draft202012Validator({**request_schema, "components": spec["components"]}, format_checker=FormatChecker()).validate(load(ROOT / "examples/backtest.json"))


def main():
    collection = load(POSTMAN / "fivesocket.postman_collection.json")
    environment = load(POSTMAN / "fivesocket.postman_environment.json")
    Draft4Validator(load(sys.argv[1])).validate(collection)
    assert collection["auth"] == {"type": "bearer", "bearer": [{"key": "token", "value": "{{apiKey}}", "type": "string"}]}
    assert [folder["name"] for folder in collection["item"]] == [
        "Start here: read the demo account", "Accounts", "Market data", "History", "Analytics", "Trading",
    ]
    assert environment["_postman_variable_scope"] == "environment"
    env = {variable["key"]: variable for variable in environment["values"]}
    assert len(env) == len(environment["values"])
    assert env["apiKey"] == {"key": "apiKey", "value": "", "type": "secret", "enabled": True}
    assert env["baseUrl"]["value"] == "https://api.fivesocket.com"
    assert env["accountId"]["value"] == "demo"
    assert env["tradingAccountId"]["value"] == "replace-me"
    for folder in collection["item"]:
        for item in folder["item"]:
            assert item["request"]["url"]["path"][0] == "v1"
            assert item["response"], item["name"]
            for response in item["response"]:
                if response["body"] is not None:
                    json.loads(response["body"])
    if len(sys.argv) > 2:
        check_examples(collection, load(sys.argv[2]))
    total = sum(len(folder["item"]) for folder in collection["item"])
    print(f"Validated Postman v2.1 collection ({total} requests) and environment template.")


if __name__ == "__main__":
    main()
