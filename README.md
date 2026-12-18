# MT5 REST API examples

Call the hosted [FiveSocket MT5 REST API](https://fivesocket.com/mt5-rest-api) from Python, Node.js, cURL, or Postman. FiveSocket is not affiliated with MetaQuotes.

## Get a key and read the demo balance

1. Open the [built-in demo](https://app.fivesocket.com/demo?flow=signUp) and sign up. It has sample data and needs no MT5 login or card.
2. Select **Issue read-only key** and copy the key. It is shown once.
3. With Python 3.10+ installed, run these lines from the repo root:

```bash
export FIVESOCKET_KEY="mt5_live_..."
python3 python/example.py balance
```

The account ID defaults to `demo`. Set `FIVESOCKET_ACCOUNT_ID` to read a different linked account.

## Examples

Use `python3 python/example.py`, `node node/example.ts` (Node.js 22.18+), or `bash curl/example.sh` (Bash 4+, cURL, jq, and OpenSSL for orders), followed by an example name.

| Example | What it does |
| --- | --- |
| `balance` | Read balance, equity, and margin. |
| `positions` | List open positions. |
| `candles` | Read the last ten completed hourly EURUSD bars. |
| `history-export > history.jsonl` | Follow deal export cursors and write one JSON object per line. |
| `backtest` | Run an example moving-average rule over the last 28 complete UTC days. |
| `server-check [SERVER]` | Check an MT5 server name. Needs a key with `servers:verify` from the [API keys page](https://app.fivesocket.com/api-keys). Defaults to `MetaQuotes-Demo`. If given a request ID after a dropped check, run `server-status REQUEST_ID`. |
| `order --confirm-order ACCOUNT SYMBOL buy\|sell VOLUME` | Submit one market order using a key with `trading:execute` and an explicitly named linked broker demo account with execution enabled. |

The order example can place a real trade if you give it a live account. Use a broker demo account. FiveSocket's built-in `demo` is read-only. The example sends the order once with a fresh idempotency key and checks unknown outcomes by command ID. To resume, run `order-status ACCOUNT COMMAND_ID`. If no command ID came back, check **Accounts → Trade commands** for the printed client order ID before taking further action.

## Postman

Import both JSON files from `postman/`. Select **FiveSocket demo**, set `apiKey` in your local environment, then send **Get balance** in **Start here: read the demo account**. The saved responses use fictional data. Follow the individual request descriptions to unlock writes and send them one at a time.

Regenerate from a FiveSocket gateway OpenAPI document with `bun run postman/generate.ts /path/to/openapi.json`. Append `--check` to verify the committed JSON. Run the fake-server tests with `python3 -m unittest discover -s tests -v` and the Postman guard tests with `bun test tests/postman.test.ts`.

[MT5 REST API overview](https://fivesocket.com/mt5-rest-api) · [API quickstart](https://docs.fivesocket.com/quickstart) · [Python package](https://pypi.org/project/fivesocket/)
