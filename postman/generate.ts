import { readFileSync, writeFileSync } from "node:fs"
import { STATUS_CODES } from "node:http"
import { at, commandExample, commandId, responses } from "./fixtures.ts"

const here = (name: string) => new URL(name, import.meta.url)
const json = (value: unknown) => JSON.stringify(value, null, 2)
const [file, mode] = process.argv.slice(2)
if (!file || (mode && mode !== "--check")) throw new Error("Usage: bun run postman/generate.ts OPENAPI_JSON [--check]")
const spec = JSON.parse(readFileSync(file, "utf8"))
const baseUrl = spec.servers[0].url
const demo = "demo"

const folderNames = ["Start here: read the demo account", "Accounts", "Market data", "History", "Analytics", "Trading"]
const titles = [
    ["Get balance", "Get positions", "Get account snapshot"],
    ["List accounts", "Link account", "Disable account", "Check server name", "Read server check result"],
    ["Get quotes", "Get candles", "Get symbols", "Get economic news windows"],
    ["List closed trades", "List deals", "List historical orders", "Export history page"],
    ["Get prop rule status", "Run a backtest", "Get paired trades", "Get performance summary", "Audit a closed trade"],
    ["Get execution configuration", "Enable execution", "Disable execution", "Get execution capabilities", "List working orders",
     "Submit order", "Get order status", "Modify order", "Cancel order", "Get execution symbols",
     "Modify position protection", "Close position", "Check order command"],
]
const routes: Record<string, string> = {
    "GET /accounts": "List accounts",
    "POST /accounts": "Link account",
    "DELETE /accounts/{accountId}": "Disable account",
    "POST /server-verifications": "Check server name",
    "GET /server-verifications/{requestId}": "Read server check result",
    "GET /market/news-windows": "Get economic news windows",
}
const accountRoutes: Record<string, string> = {
    "GET balance": "Get balance",
    "GET positions": "Get positions",
    "GET snapshot": "Get account snapshot",
    "GET quotes": "Get quotes",
    "GET candles": "Get candles",
    "GET symbols": "Get symbols",
    "GET trades": "List closed trades",
    "GET deals": "List deals",
    "GET orders": "List historical orders",
    "GET history/export": "Export history page",
    "GET prop-status": "Get prop rule status",
    "POST backtests": "Run a backtest",
    "GET paired-trades": "Get paired trades",
    "GET performance-summary": "Get performance summary",
    "GET execution-audit": "Audit a closed trade",
    "GET execution": "Get execution configuration",
    "PUT execution": "Enable execution",
    "DELETE execution": "Disable execution",
    "GET execution/capabilities": "Get execution capabilities",
    "GET execution/orders": "List working orders",
    "POST execution/orders": "Submit order",
    "GET execution/orders/{orderId}": "Get order status",
    "PATCH execution/orders/{orderId}": "Modify order",
    "DELETE execution/orders/{orderId}": "Cancel order",
    "GET execution/symbols": "Get execution symbols",
    "PATCH execution/positions/{positionId}": "Modify position protection",
    "POST execution/positions/{positionId}/close": "Close position",
    "GET execution/commands/{commandId}": "Check order command",
}
const variables = {
    symbol: "EURUSD", symbols: "EURUSD", timeframe: "H1", serverName: "MetaQuotes-Demo",
    orderId: "10011", positionId: "10001", exitDealId: "10012", commandId, requestId: "example-server-check-id",
    tradingAccountId: "replace-me", confirmTradingWrite: "", confirmAccountWrite: "",
    linkedAccountId: "replace-me", mt5Login: "", mt5Password: "",
}
const queryValues: Record<string, string> = {
    symbol: "{{symbol}}", symbols: "{{symbols}}", timeframe: "{{timeframe}}", count: "1",
    from: "{{from}}", to: "{{to}}", limit: "25", cursor: "", exportToken: "", requireSynced: "false",
    dataset: "deals", offset: "0", exitDealId: "{{exitDealId}}", currency: "USD", window: "24h", lookback: "0h",
}
const requestBodies: Record<string, unknown> = {
    AccountCredentials: { login: "{{mt5Login}}", password: "{{mt5Password}}", server: "{{serverName}}" },
    ConfigureAccountExecutionRequest: { symbols: [{ symbol: "{{symbol}}", maxVolume: "0.01" }] },
    CreateOrderRequest: { clientOrderId: "{{generatedClientOrderId}}", symbol: "{{symbol}}", side: "buy", type: "market", volume: "0.01" },
    ModifyOrderRequest: { stopLoss: "1.08000" },
    ModifyPositionRequest: { stopLoss: "1.08000" },
    ClosePositionRequest: { clientOrderId: "{{generatedClientOrderId}}", volume: "0.01" },
    ServerVerificationRequest: { server: "{{serverName}}" },
    BacktestRequest: JSON.parse(readFileSync(here("../examples/backtest.json"), "utf8")),
}

const refName = (schema: any): string => schema?.$ref?.split("/").at(-1) ?? ""
function guard(id?: string, confirmation?: string, credentials = false) {
    const condition = id
        ? `!account || account.toLowerCase() === "${demo}" || account.toLowerCase() === "replace-me" || pm.variables.get("${confirmation}") !== account`
        : 'pm.variables.get("confirmAccountWrite") !== "LINK" || !pm.variables.get("mt5Login") || !pm.variables.get("mt5Password")'
    const lines = [
        ...(id ? [
            'pm.variables.set("confirmedWriteAccountId", "replace-me");',
            `const account = String(pm.variables.get("${id}") || "").trim();`,
        ] : []),
        `if (${condition}) {`,
        '    console.warn("Request skipped. Follow the confirmation steps in its description.");',
        "    pm.execution.skipRequest();",
        '    throw new Error("Write confirmation required.");',
        "}",
        ...(id ? ['pm.variables.set("confirmedWriteAccountId", account);'] : []),
        'pm.request.headers.upsert({ key: "Idempotency-Key", value: pm.variables.replaceIn("{{$guid}}") });',
        'pm.variables.set("generatedClientOrderId", "ex-" + pm.variables.replaceIn("{{$guid}}").replaceAll("-", "").slice(0, 20));',
        ...(credentials ? [
            "pm.request.body.update(JSON.stringify({",
            '    login: pm.variables.get("mt5Login"),',
            '    password: pm.variables.get("mt5Password"),',
            '    server: pm.variables.get("serverName"),',
            "}));",
        ] : []),
    ]
    const instruction = credentials
        ? "Set mt5Login and mt5Password locally, set confirmAccountWrite to LINK, and send this request by itself. Clear these variables after sending."
        : `Replace ${id} with the linked account ID and set ${confirmation} to the same ID. Review the request and send it by itself. Clear the confirmation after sending.`
    return { instruction, event: { listen: "prerequest", script: { type: "text/javascript", exec: lines } } }
}

function relativeDates() {
    return {
        listen: "prerequest",
        script: {
            type: "text/javascript",
            exec: [
                "const end = new Date();",
                "end.setUTCHours(0, 0, 0, 0);",
                'pm.variables.set("to", end.toISOString());',
                'pm.variables.set("from", new Date(end.getTime() - 28 * 86400000).toISOString());',
            ],
        },
    }
}

function makeItem(name: string, path: string, method: string, operation: any, folder: number) {
    const params = operation.parameters ?? []
    const write = params.some((param: any) => param.in === "header" && param.name.toLowerCase() === "idempotency-key")
    const trading = folder === 5
    const accountVariable = trading && (write || name === "Check order command") ? "tradingAccountId" : write ? "linkedAccountId" : "accountId"
    const check = write && (name === "Link account"
        ? guard(undefined, undefined, true)
        : guard(accountVariable, trading ? "confirmTradingWrite" : "confirmAccountWrite"))
    const role = trading ? "trading:execute" : name.includes("server") ? "servers:verify" :
        name === "List accounts" ? "accounts:read" : write ? "accounts:write" : "data:read"
    const warning = trading ? "This can affect real trades. Use a broker demo account." : "This changes which accounts are linked."
    const hint = check ? ` Warning: ${warning} ${check.instruction}` : ""
    const orderHint = trading && write ? " If the outcome is unknown, use Check order command with the returned command ID. Check Trade commands if no ID is available." : ""
    const hasDates = ["Get paired trades", "Get performance summary", "Audit a closed trade", "Run a backtest"].includes(name)
    const header = [{ key: "Accept", value: "application/json" }]
    const bodySchema = operation.requestBody?.content?.["application/json"]?.schema
    let body = bodySchema ? requestBodies[refName(bodySchema)] : undefined
    if (bodySchema && !body) throw new Error(`Missing request body example for ${name}.`)
    if (name === "Run a backtest") body = { ...(body as any), rule: { ...(body as any).rule, from: "{{from}}", to: "{{to}}" } }
    if (body) header.push({ key: "Content-Type", value: "application/json" })
    const segments = path.slice(1).split("/").map(segment => segment.replace(/^\{(.+)\}$/, (_, key) => `{{${key === "accountId" ? (write ? "confirmedWriteAccountId" : accountVariable) : key}}}`))
    const query = params.filter((param: any) => param.in === "query").map((param: any) => {
        if (!(param.name in queryValues)) throw new Error(`Missing query example for ${param.name}.`)
        const enabled = param.required || ["dataset", "count", "limit"].includes(param.name) && !(name === "Get candles" && param.name === "limit")
        return {
            key: param.name,
            value: queryValues[param.name],
            ...(!enabled && { disabled: true }),
        }
    })
    const activeQuery = query.filter((param: any) => !param.disabled).map((param: any) => `${param.key}=${param.value}`).join("&")
    const guidance: Record<string, string> = {
        "Read server check result": " Set requestId to the ID returned by the server check.",
        "Export history page": " Enable cursor and use nextCursor from the last page to continue. Keep the same dataset.",
        "Audit a closed trade": " Set exitDealId from Get paired trades.",
        "Check order command": " Set tradingAccountId and commandId from the order attempt. Honor Retry-After before checking again.",
    }
    const request = {
        method, header, description: `${[operation.summary, operation.description].filter(Boolean).map((text: string) => text.endsWith(".") ? text : text + ".").join(" ")}\n\nRequires ${role}.${hint}${orderHint}${guidance[name] ?? ""}\n\nReference: https://fivesocket.com/mt5-rest-api`,
        url: {
            raw: `{{baseUrl}}/${segments.join("/")}${activeQuery ? "?" + activeQuery : ""}`,
            host: ["{{baseUrl}}"], path: segments, ...(query.length && { query }),
        },
        ...(body && { body: { mode: "raw", raw: json(body), options: { raw: { language: "json" } } } }),
    }
    const response = Object.entries<any>(operation.responses)
        .filter(([code, value]) => code.startsWith("2") && (code !== "202" || refName(value.content?.["application/json"]?.schema) === "ExecutionCommand"))
        .map(([code, value]) => {
            const schema = value.content?.["application/json"]?.schema
            const type = refName(schema) || (name === "Get candles" ? "Candles" : name === "Export history page" ? "DealsObservation" : "")
            let example = type === "ExecutionCommand" ? commandExample(name, code === "202") : responses[type]
            if (name === "Enable execution") example = { accountId: "example-linked-account", status: "enabled", symbols: [{ symbol: "EURUSD", maxVolume: "0.01" }], updatedAt: at }
            if (schema && !example) throw new Error(`Missing response example for ${name}.`)
            return {
                name: code === "202" ? "Outcome pending" : STATUS_CODES[Number(code)],
                originalRequest: request, status: STATUS_CODES[Number(code)], code: Number(code),
                header: [...(schema ? [{ key: "Content-Type", value: "application/json" }] : []), ...(code === "202" ? [{ key: "Retry-After", value: "2" }] : [])],
                body: schema ? json(example) : null,
            }
        })
    return { name, ...((check || hasDates) && { event: [check ? check.event : relativeDates()] }), request, response }
}

const unlisted = new Set(["POST /accounts/{accountId}/candles"])
const items = new Map()
const methods = new Set(["get", "post", "put", "patch", "delete", "head", "options", "trace"])
for (const [path, operations] of Object.entries<any>(spec.paths)) {
    if (!path.startsWith("/v1/")) continue
    for (const [verb, operation] of Object.entries<any>(operations)) {
        if (!methods.has(verb)) continue
        if (!operation.security?.some((auth: any) => "bearerAuth" in auth)) continue
        const method = verb.toUpperCase()
        const route = path.slice(3)
        const name = routes[`${method} ${route}`] ?? accountRoutes[`${method} ${route.replace(/^\/accounts\/\{accountId\}\//, "")}`]
        const folder = titles.findIndex(group => group.includes(name))
        if (unlisted.has(`${method} ${route}`)) continue
        if (folder === -1) throw new Error(`Review unclassified route ${method} ${path}.`)
        items.set(name, makeItem(name, path, method, operation, folder))
    }
}
const collectionDescription = [
    "# FiveSocket MT5 REST API",
    "A hosted REST API for MetaTrader 5 (MT5). Read balance, positions, live quotes, candles and history, check prop-firm rules, run backtests and place orders over HTTPS with a bearer key. Full guide: https://fivesocket.com/mt5-rest-api",
    "## Quick start",
    "1. Get a read-only key for the built-in demo account at https://app.fivesocket.com/demo. It needs no MT5 login and no card.",
    "2. Select the **FiveSocket demo** environment and set `apiKey`.",
    "3. Open **Start here: read the demo account** and send **Get balance**.",
    "## Authentication",
    "Every request sends `Authorization: Bearer {{apiKey}}` to `" + baseUrl + "`. Keys carry scopes: `data:read` for account data, quotes, candles and history, `accounts:read` and `accounts:write` for linked accounts, `servers:verify` for server name checks, and `trading:execute` for orders.",
    "## Your own MT5 account",
    "Link an account with **Accounts > Link account** using the exact server name shown in your MT5 terminal, then set `accountId` to the returned ID. **Check server name** confirms a server name before you link.",
    "## Writes",
    "Requests that change accounts or send orders are skipped until you follow the confirmation steps in their description. Each write sends an `Idempotency-Key`, so a repeated request returns the first result.",
    "## Errors",
    "Errors return JSON with `error.code`, `error.message` and `error.requestId`. Honor `Retry-After` on 429 and 503. Error reference: https://docs.fivesocket.com/errors-and-limits",
    "## More",
    "- Guide and endpoint list: https://fivesocket.com/mt5-rest-api",
    "- Documentation: https://docs.fivesocket.com",
    "- OpenAPI document: " + baseUrl + "/v1/openapi.json",
    "- Code examples (curl, Python, Node.js): https://github.com/fivesocket/mt5-rest-api-examples",
    "All saved responses are fictional. FiveSocket is not affiliated with MetaQuotes.",
].join("\n\n")
const folderDescriptions = [
    "Three read-only requests against the built-in demo account. Send these first to confirm your key works.",
    "List, link and disable MT5 accounts, and check a broker server name before linking.",
    "Live quotes, candles, symbol specifications and economic news windows.",
    "Closed trades, deals and historical orders, with a paged export for large histories.",
    "Calculated from account history: prop-firm rule status, backtests, paired trades, performance and execution audits.",
    "Enable execution per account and symbol, then submit, modify, cancel and track orders. Use a broker demo account while testing.",
]
function output(name: string, value: unknown) {
    const file = here(name)
    const contents = json(value) + "\n"
    if (mode === "--check") {
        if (readFileSync(file, "utf8") !== contents) throw new Error(`Regenerate ${name}.`)
    } else writeFileSync(file, contents)
}
output("fivesocket.postman_collection.json", {
    info: {
        name: "MT5 REST API examples",
        description: collectionDescription,
        schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    auth: { type: "bearer", bearer: [{ key: "token", value: "{{apiKey}}", type: "string" }] },
    variable: Object.entries({ baseUrl, accountId: demo, confirmedWriteAccountId: "replace-me", ...variables, mt5Login: undefined, mt5Password: undefined })
        .filter(([, value]) => value !== undefined).map(([key, value]) => ({ key, value })),
    item: folderNames.map((name, index) => ({
        name, description: folderDescriptions[index], item: titles[index].map(title => {
            if (!items.has(title)) throw new Error(`Missing operation for ${title}.`)
            return items.get(title)
        }),
    })),
})
output("fivesocket.postman_environment.json", {
    id: "88fb10de-2176-47c6-9d2b-84e229c1f4ad",
    name: "FiveSocket demo",
    values: Object.entries({ baseUrl, apiKey: "", accountId: demo, ...variables }).map(([key, value]) => ({
        key, value, type: ["apiKey", "mt5Password", "mt5Login"].includes(key) ? "secret" : "default", enabled: true,
    })),
    _postman_variable_scope: "environment",
})
