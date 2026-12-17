import http.client
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import quote, urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import uuid4

BASE = os.environ.get("FIVESOCKET_BASE_URL", "https://api.fivesocket.com").rstrip("/")
ROOT = Path(__file__).resolve().parents[1]
OUTCOMES = {"accepted", "rejected", "unresolved"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def request(method, path, body=None, key=None):
    token = os.environ.get("FIVESOCKET_KEY")
    if not token:
        raise ValueError("Set FIVESOCKET_KEY.")
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/json, application/x-ndjson"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    if key:
        headers["Idempotency-Key"] = key
    data = json.dumps(body).encode() if body is not None else None
    req = Request(f"{BASE}/v1{path}", data, headers, method=method)
    try:
        response = build_opener(NoRedirect()).open(req, timeout=215)
    except HTTPError as error:
        response = error
    with response:
        if response.headers.get_content_type() == "application/x-ndjson":
            result = verification_events(response)
        else:
            result = json.load(response)
        return response.code, result, response.headers.get("Retry-After")


def verification_events(response):
    request_id = None
    try:
        for line in response:
            if not line.strip():
                continue
            event = json.loads(line)
            if event["type"] == "pending":
                request_id = event["requestId"]
            elif event["type"] == "result":
                return event["verification"]
            elif event["type"] == "error":
                return {"error": event["error"]}
    except (OSError, http.client.HTTPException, ValueError):
        if request_id is None:
            raise
    if request_id:
        raise ValueError(f"Check incomplete. Use server-status {request_id}.")
    raise ValueError("Server check ended before a result.")


def delay(header):
    return int(header) if header and header.isascii() and header.isdecimal() else 2


def checked(status, body):
    if not 200 <= status < 300 or status == 202 or "error" in body:
        raise ValueError(f"HTTP {status}: {body.get('error', {}).get('code', 'incomplete')}")
    return body


def read(method, path, body=None):
    for attempt in range(8):
        status, result, retry_after = request(method, path, body)
        if status != 202 or result.get("error", {}).get("code") != "account_warming":
            return checked(status, result)
        if attempt < 7:
            time.sleep(delay(retry_after))
    raise ValueError("Account is still warming.")


def backtest():
    payload = json.loads((ROOT / "examples/backtest.json").read_text())
    end = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    payload["rule"]["from"] = (end - timedelta(days=28)).strftime("%Y-%m-%dT%H:%M:%SZ")
    payload["rule"]["to"] = end.strftime("%Y-%m-%dT%H:%M:%SZ")
    return payload


def history(account):
    query = {"dataset": "deals", "limit": 100}
    while True:
        page = read("GET", f"{account}/history/export?{urlencode(query)}")
        for deal in page["data"]:
            print(json.dumps(deal))
        if not page["nextCursor"]:
            return
        query["cursor"] = page["nextCursor"]


def account_path(account_id):
    return f"/accounts/{quote(account_id, safe='')}"


def order_account(account_id):
    if not re.fullmatch(r"[A-Za-z0-9_-]+", account_id) or account_id.lower() in {"demo", "replace-me"}:
        raise ValueError("Supply the ID of your own linked broker demo account.")
    return account_path(account_id)


def poll(account, command_id, retry_after=None):
    path = f"{account}/execution/commands/{quote(command_id, safe='')}"
    for attempt in range(8):
        if retry_after is not None or attempt:
            time.sleep(delay(retry_after))
        status, result, retry_after = request("GET", path)
        if status == 202 or result.get("outcome") == "commit_unknown" or result.get("error", {}).get("code") == "commit_unknown":
            continue
        return checked(status, result)
    raise ValueError(f"Outcome still unknown. Use order-status with command ID {command_id}.")


def submit(account_id, symbol, side, volume):
    account = order_account(account_id)
    if not symbol.strip() or side not in {"buy", "sell"} or not re.fullmatch(r"(?:[1-9][0-9]*(?:\.[0-9]+)?|0\.[0-9]*[1-9][0-9]*)", volume):
        raise ValueError("Supply a symbol, buy or sell, and a positive decimal volume.")
    if not os.environ.get("FIVESOCKET_KEY"):
        raise ValueError("Set FIVESOCKET_KEY.")
    key = str(uuid4())
    client_id = f"ex-{uuid4().hex[:20]}"
    body = {"symbol": symbol, "side": side, "type": "market", "volume": volume, "clientOrderId": client_id}
    print(f"Submitting once. Client order ID {client_id}.", file=sys.stderr)
    try:
        status, result, retry_after = request("POST", f"{account}/execution/orders", body, key)
    except (OSError, http.client.HTTPException, ValueError) as error:
        raise ValueError("Submission outcome unknown. Check Trade commands using the client order ID before taking further action.") from error
    if status == 202 or result.get("outcome") == "commit_unknown" or result.get("error", {}).get("code") == "commit_unknown":
        command_id = result.get("commandId") or result.get("error", {}).get("details", {}).get("commandId")
        if not command_id:
            raise ValueError("Submission outcome unknown and no command ID returned. Check Trade commands using the client order ID.")
        print(f"Command ID {command_id}. Checking outcome.", file=sys.stderr)
        return poll(account, command_id, retry_after or "2")
    if status >= 500:
        raise ValueError(f"Submission returned HTTP {status}. Check Trade commands using the client order ID before taking further action.")
    return checked(status, result)


def main(args):
    match args:
        case ["balance" | "positions" as resource]:
            return read("GET", f"{account_path(os.getenv('FIVESOCKET_ACCOUNT_ID', 'demo'))}/{resource}")
        case ["candles"]:
            return read("GET", f"{account_path(os.getenv('FIVESOCKET_ACCOUNT_ID', 'demo'))}/candles?symbol=EURUSD&timeframe=H1&count=10")
        case ["history-export"]:
            history(account_path(os.getenv("FIVESOCKET_ACCOUNT_ID", "demo")))
            return None
        case ["backtest"]:
            return read("POST", f"{account_path(os.getenv('FIVESOCKET_ACCOUNT_ID', 'demo'))}/backtests", backtest())
        case ["server-check", *servers] if len(servers) <= 1:
            return read("POST", "/server-verifications", {"server": servers[0] if servers else "MetaQuotes-Demo"})
        case ["server-status", request_id]:
            return read("GET", f"/server-verifications/{quote(request_id, safe='')}")
        case ["order", "--confirm-order", account_id, symbol, side, volume]:
            return submit(account_id, symbol, side, volume)
        case ["order", *_]:
            raise ValueError("Order requires --confirm-order ACCOUNT SYMBOL buy|sell VOLUME.")
        case ["order-status", account_id, command_id]:
            return poll(order_account(account_id), command_id)
        case _:
            raise ValueError("Choose balance, positions, candles, history-export, backtest, server-check, server-status, order, or order-status.")


if __name__ == "__main__":
    try:
        output = main(sys.argv[1:])
        if output is not None:
            print(json.dumps(output, indent=2))
        if sys.argv[1] in {"order", "order-status"} and output.get("outcome") != "accepted":
            if output.get("outcome") not in OUTCOMES:
                print("Unexpected command response. Check Trade commands.", file=sys.stderr)
            sys.exit(1)
    except (ValueError, KeyError, OSError, http.client.HTTPException) as error:
        sys.exit(str(error))
