# MT5 REST API examples

Read and trade a MetaTrader 5 account over plain HTTPS, from any language and any operating system. These are runnable examples for the hosted [FiveSocket MT5 REST API](https://fivesocket.com/mt5-rest-api) in Python, Node.js, cURL and Postman. There is no Windows machine, VPS or terminal to run, and the built-in demo needs no MT5 login or card.

```bash
curl -H "Authorization: Bearer $FIVESOCKET_KEY" \
  https://api.fivesocket.com/v1/accounts/demo/balance
```

FiveSocket is not affiliated with MetaQuotes.

## Endpoints

All paths are under `https://api.fivesocket.com/v1`. Use `demo` as the account ID for the built-in demo.

| Method and path | Returns |
| --- | --- |
| `GET /accounts/{id}/balance` | Balance, equity, margin and currency. |
| `GET /accounts/{id}/positions` | Open positions with volume, price, stops and floating result. |
| `GET /accounts/{id}/quotes?symbols=EURUSD,XAUUSD` | Live bid, ask, spread and symbol trading rules, with a read-only key. |
| `GET /accounts/{id}/candles?symbol=EURUSD&timeframe=H1&count=100` | Completed bars from your broker: M1, M5, M15, H1, H4 or D1. |
| `GET /accounts/{id}/trades`, `/deals`, `/orders` | Closed trades, raw deals and historical orders. |
| `GET /accounts/{id}/history/export` | Full deal or order history, one page at a time. |
| `GET /accounts/{id}/symbols?symbols=EURUSD` | Contract size, tick size and tick value. |
| `POST /accounts/{id}/backtests` | A rule replayed over your broker's candles. |
| `POST /accounts/{id}/execution/orders` | Submit an order. Off until you enable execution and issue a key with `trading:execute`. |
| `PATCH` and `DELETE /accounts/{id}/execution/orders/{orderId}` | Modify or cancel a pending order. |
| `POST /accounts/{id}/execution/positions/{positionId}/close` | Close a position. |
| `POST /accounts` | Link an MT5 account by login, password and server name. |

The full reference is in the [API docs](https://docs.fivesocket.com/quickstart). If your Python script already uses the `MetaTrader5` package, the [`fivesocket` package](https://github.com/fivesocket/fivesocket-python) keeps the same function names on Linux and macOS.

## Get a key and read the demo balance

1. Open the [built-in demo](https://app.fivesocket.com/demo?flow=signUp) and sign up. It has sample data and needs no MT5 login or card.
2. With the demo on, workspace owners and admins can select **Issue read-only key**, then **Issue key**. Copy it now. If the button is missing, use an existing key with `data:read` or ask your workspace admin for read access.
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

For the built-in demo, [import three read-only requests](https://fivesocket.com/mt5-rest-api#try-the-mt5-api-in-postman) to check a balance, a gold contract and ten completed hourly bars.

Fork the collection from the public [FiveSocket workspace on Postman](https://www.postman.com/fivesocket-216090/fivesocket-mt5-rest-api/overview), or import both JSON files from `postman/`. Select **FiveSocket demo**, set `apiKey` in your local environment, then send **Get balance** in **Start here: read the demo account**. The saved responses use fictional data. Follow the individual request descriptions to unlock writes and send them one at a time.

Regenerate from a FiveSocket gateway OpenAPI document with `bun run postman/generate.ts /path/to/openapi.json`. Append `--check` to verify the committed JSON. Run the fake-server tests with `python3 -m unittest discover -s tests -v` and the Postman guard tests with `bun test tests/postman.test.ts`.

[MT5 REST API overview](https://fivesocket.com/mt5-rest-api) · [API quickstart](https://docs.fivesocket.com/quickstart) · [Python package](https://pypi.org/project/fivesocket/)
