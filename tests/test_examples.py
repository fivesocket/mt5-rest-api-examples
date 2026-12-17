import json
import os
import re
import subprocess
import sys
import threading
import unittest
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1]
CLIENTS = (
    (sys.executable, "python/example.py"),
    ("node", "node/example.ts"),
    ("bash", "curl/example.sh"),
)
ACCOUNT = "/v1/accounts/demo"
ORDER = "/v1/accounts/broker-demo/execution/orders"
COMMAND_ID = "314afb31-b5ce-4778-9d81-93d445c85d98"
COMMAND = f"/v1/accounts/broker-demo/execution/commands/{COMMAND_ID}"


class FakeApi(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        self.respond()

    def do_POST(self):
        self.respond()

    def respond(self):
        path = urlsplit(self.path)
        size = int(self.headers.get("Content-Length", 0))
        data = json.loads(self.rfile.read(size)) if size else None
        query = parse_qs(path.query)
        self.server.calls.append((self.command, path.path, query, data, self.headers.get("Idempotency-Key")))
        scenario = self.server.scenario
        status = 200
        content_type = "application/json"
        headers = {}
        if self.headers.get("Authorization") != "Bearer local-fake":
            status, body = 401, {"error": {"code": "invalid_api_key"}}
        elif path.path == f"{ACCOUNT}/balance":
            if scenario == "warming" and len(self.server.calls) == 1:
                status, body = 202, {"error": {"code": "account_warming"}}
                headers = {"Retry-After": "0"}
            else:
                body = {"accountId": "demo", "balance": "10021.85"}
        elif path.path == f"{ACCOUNT}/positions":
            body = {"positions": [{"symbol": "EURUSD"}]}
        elif path.path == f"{ACCOUNT}/candles":
            body = {"data": [{"close": "1.08655"}]}
        elif path.path == f"{ACCOUNT}/history/export":
            body = {"data": [{"id": "2"}], "nextCursor": None} if query.get("cursor") else {
                "data": [{"id": "1"}], "nextCursor": "next+page/=",
            }
        elif path.path == f"{ACCOUNT}/backtests":
            body = {"calculated": {"metrics": {"trades": 5}}}
        elif path.path in {"/v1/server-verifications", "/v1/server-verifications/req-1"}:
            body = {"server": "MetaQuotes-Demo", "status": "resolved"}
            if scenario in {"ndjson", "pending"} and self.command == "POST":
                content_type = "application/x-ndjson"
                events = [{"type": "pending", "requestId": "req-1"}]
                if scenario == "ndjson":
                    events.append({"type": "result", "verification": body})
                body = "\n\n".join(map(json.dumps, events))
        elif path.path == ORDER:
            headers = {"Retry-After": "0"}
            if scenario == "dropped":
                self.close_connection = True
                return
            if scenario == "redirect":
                status, body = 307, {"error": {"code": "redirect"}}
                headers["Location"] = ORDER
            elif scenario == "unknown-504":
                status, body = 504, {"error": {"code": "commit_unknown", "details": {"commandId": COMMAND_ID}}}
            elif scenario == "missing-id":
                status, body = 504, {"error": {"code": "commit_unknown"}}
            elif scenario == "accepted":
                body = {"commandId": COMMAND_ID, "outcome": "accepted"}
            else:
                status, body = 202, {"commandId": COMMAND_ID, "outcome": "commit_unknown"}
        elif path.path == COMMAND:
            polls = sum(call[1] == COMMAND for call in self.server.calls)
            if polls == 1:
                status, body = 202, {"commandId": COMMAND_ID, "outcome": "commit_unknown"}
                headers = {"Retry-After": "0"}
            else:
                terminal = "unresolved" if scenario == "unresolved" else "accepted"
                body = {"commandId": COMMAND_ID, "outcome": terminal}
        else:
            status, body = 404, {"error": {"code": "invalid_request"}}
        raw = (body if isinstance(body, str) else json.dumps(body)).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(raw)))
        for key, value in headers.items():
            self.send_header(key, value)
        self.end_headers()
        self.wfile.write(raw)


class Examples(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), FakeApi)
        cls.thread = threading.Thread(target=cls.server.serve_forever)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def run_example(self, client, *args, scenario="", success=True):
        self.server.calls = []
        self.server.scenario = scenario
        env = os.environ.copy()
        env.pop("FIVESOCKET_ACCOUNT_ID", None)
        env.update(
            FIVESOCKET_KEY="local-fake",
            FIVESOCKET_BASE_URL=f"http://127.0.0.1:{self.server.server_port}",
            NO_PROXY="127.0.0.1",
        )
        result = subprocess.run([*client, *args], cwd=ROOT, env=env, capture_output=True, text=True, timeout=15)
        self.assertNotIn("local-fake", result.stderr + result.stdout)
        self.assertEqual(result.returncode == 0, success, result.stderr)
        return result

    def test_account_reads_and_warming(self):
        for client in CLIENTS:
            for name, field in (("balance", "balance"), ("positions", "positions"), ("candles", "data")):
                with self.subTest(client=client, example=name):
                    scenario = "warming" if name == "balance" else ""
                    result = self.run_example(client, name, scenario=scenario)
                    self.assertIn(field, json.loads(result.stdout))
                    self.assertEqual(self.server.calls[-1][:2], ("GET", f"{ACCOUNT}/{name}"))
                    if name == "balance":
                        self.assertEqual(len(self.server.calls), 2)
                    if name == "candles":
                        self.assertEqual(self.server.calls[0][2], {"symbol": ["EURUSD"], "timeframe": ["H1"], "count": ["10"]})

    def test_history_export_pages(self):
        for client in CLIENTS:
            with self.subTest(client=client):
                result = self.run_example(client, "history-export")
                self.assertEqual([json.loads(line)["id"] for line in result.stdout.splitlines()], ["1", "2"])
                self.assertEqual(self.server.calls[1][2]["cursor"], ["next+page/="])
                self.assertEqual(self.server.calls[0][2]["dataset"], ["deals"])

    def test_backtest(self):
        for client in CLIENTS:
            with self.subTest(client=client):
                result = self.run_example(client, "backtest")
                self.assertEqual(json.loads(result.stdout)["calculated"]["metrics"]["trades"], 5)
                method, path, _, body, key = self.server.calls[0]
                self.assertEqual((method, path, key), ("POST", f"{ACCOUNT}/backtests", None))
                rule = body["rule"]
                start, end = [datetime.fromisoformat(rule[key].replace("Z", "+00:00")) for key in ("from", "to")]
                self.assertEqual(end - start, timedelta(days=28))
                self.assertEqual(rule["entries"][0]["when"]["kind"], "crossesAbove")

    def test_server_verification_json_ndjson_and_recovery(self):
        for client in CLIENTS:
            for scenario in ("", "ndjson", "pending"):
                with self.subTest(client=client, scenario=scenario):
                    result = self.run_example(client, "server-check", scenario=scenario, success=scenario != "pending")
                    self.assertEqual(self.server.calls[0][:2], ("POST", "/v1/server-verifications"))
                    self.assertEqual(self.server.calls[0][3], {"server": "MetaQuotes-Demo"})
                    if scenario == "pending":
                        self.assertIn("server-status req-1", result.stderr)
                        result = self.run_example(client, "server-status", "req-1")
                    self.assertEqual(json.loads(result.stdout)["status"], "resolved")

    def test_order_refuses_unguarded_and_builtin_demo(self):
        for client in CLIENTS:
            for args in (("broker-demo", "EURUSD", "buy", "0.01"),
                         ("--confirm-order", "demo", "EURUSD", "buy", "0.01"),
                         ("--confirm-order", "replace-me", "EURUSD", "buy", "0.01"),
                         ("--confirm-order", "broker-demo", "EURUSD", "buy", "0.00")):
                with self.subTest(client=client, args=args):
                    self.run_example(client, "order", *args, success=False)
                    self.assertEqual(self.server.calls, [])

    def test_single_submission_with_polling(self):
        for client in CLIENTS:
            for scenario in ("", "unknown-504", "unresolved", "accepted"):
                with self.subTest(client=client, scenario=scenario):
                    result = self.run_example(client, "order", "--confirm-order", "broker-demo", "EURUSD", "buy", "0.01",
                                              scenario=scenario, success=scenario != "unresolved")
                    expected = "unresolved" if scenario == "unresolved" else "accepted"
                    self.assertEqual(json.loads(result.stdout)["outcome"], expected)
                    calls = [(call[0], call[1]) for call in self.server.calls]
                    self.assertEqual(calls, [("POST", ORDER)] + ([] if scenario == "accepted" else [("GET", COMMAND)] * 2))
                    payload, key = self.server.calls[0][3:]
                    self.assertEqual(payload["volume"], "0.01")
                    self.assertRegex(payload["clientOrderId"], r"^ex-[a-f0-9]{20}$")
                    self.assertTrue(re.fullmatch(r"[a-f0-9-]{32,36}", key))

    def test_ambiguous_submission_and_redirect_never_replay(self):
        for client in CLIENTS:
            for scenario in ("dropped", "missing-id", "redirect"):
                with self.subTest(client=client, scenario=scenario):
                    result = self.run_example(client, "order", "--confirm-order", "broker-demo", "EURUSD", "buy", "0.01",
                                              scenario=scenario, success=False)
                    self.assertEqual([(call[0], call[1]) for call in self.server.calls], [("POST", ORDER)])
                    if scenario != "redirect":
                        self.assertIn("Trade commands", result.stderr)

    def test_resume_by_command_id_only(self):
        for client in CLIENTS:
            with self.subTest(client=client):
                result = self.run_example(client, "order-status", "broker-demo", COMMAND_ID)
                self.assertEqual(json.loads(result.stdout)["outcome"], "accepted")
                self.assertEqual([(call[0], call[1]) for call in self.server.calls], [("GET", COMMAND)] * 2)
