import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import { setTimeout as sleep } from "node:timers/promises"

type ErrorBody = { code: string; details?: { commandId?: string } }
type Body = Record<string, unknown> & {
    error?: ErrorBody
    commandId?: string
    outcome?: string
    data?: unknown[]
    nextCursor?: string | null
}
type Reply = { status: number; body: Body; retryAfter: string | null }

const base = (process.env.FIVESOCKET_BASE_URL ?? "https://api.fivesocket.com").replace(/\/+$/, "")
const readAccount = accountPath(process.env.FIVESOCKET_ACCOUNT_ID ?? "demo")

async function request(method: string, path: string, body?: unknown, key?: string): Promise<Reply> {
    const token = process.env.FIVESOCKET_KEY
    if (!token) throw new Error("Set FIVESOCKET_KEY.")
    const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        Accept: "application/json, application/x-ndjson",
    }
    if (body !== undefined) headers["Content-Type"] = "application/json"
    if (key) headers["Idempotency-Key"] = key
    const response = await fetch(`${base}/v1${path}`, {
        method, headers, body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(215_000),
    })
    const payload = response.headers.get("content-type")?.includes("application/x-ndjson")
        ? await verificationEvents(response)
        : await response.json() as Body
    return { status: response.status, body: payload, retryAfter: response.headers.get("retry-after") }
}

async function verificationEvents(response: Response): Promise<Body> {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
    let requestId: string | undefined
    let buffered = ""
    try {
        while (true) {
            const { done, value } = await reader.read()
            buffered += done ? "\n" : value
            const lines = buffered.split("\n")
            buffered = lines.pop()!
            for (const line of lines) {
                if (!line.trim()) continue
                const event = JSON.parse(line)
                if (event.type === "pending") requestId = event.requestId
                if (event.type === "result") return event.verification
                if (event.type === "error") return { error: event.error }
            }
            if (done) break
        }
    } catch (error) {
        if (!requestId) throw error
    } finally {
        await reader.cancel().catch(() => {})
    }
    throw new Error(requestId ? `Check incomplete. Use server-status ${requestId}.` : "Server check ended before a result.")
}

function delay(header: string | null): number {
    return header && /^\d+$/.test(header) ? Number(header) * 1000 : 2000
}

function checked({ status, body }: Reply): Body {
    if (status < 200 || status >= 300 || status === 202 || body.error) {
        throw new Error(`HTTP ${status}: ${body.error?.code ?? "incomplete"}`)
    }
    return body
}

async function read(method: string, path: string, body?: unknown): Promise<Body> {
    for (let attempt = 0; attempt < 8; attempt++) {
        const response = await request(method, path, body)
        if (response.status !== 202 || response.body.error?.code !== "account_warming") return checked(response)
        if (attempt < 7) await sleep(delay(response.retryAfter))
    }
    throw new Error("Account is still warming.")
}

function backtest() {
    const payload = JSON.parse(readFileSync(new URL("../examples/backtest.json", import.meta.url), "utf8"))
    const end = new Date()
    end.setUTCHours(0, 0, 0, 0)
    payload.rule.from = new Date(end.getTime() - 28 * 86_400_000).toISOString()
    payload.rule.to = end.toISOString()
    return payload
}

async function history() {
    const query = new URLSearchParams({ dataset: "deals", limit: "100" })
    while (true) {
        const page = await read("GET", `${readAccount}/history/export?${query}`)
        for (const deal of page.data!) console.log(JSON.stringify(deal))
        if (!page.nextCursor) return
        query.set("cursor", page.nextCursor)
    }
}

function accountPath(accountId: string): string {
    return `/accounts/${encodeURIComponent(accountId)}`
}

function orderAccount(accountId: string): string {
    if (!/^[A-Za-z0-9_-]+$/.test(accountId) || ["demo", "replace-me"].includes(accountId.toLowerCase())) {
        throw new Error("Supply the ID of your own linked broker demo account.")
    }
    return accountPath(accountId)
}

function unknown({ status, body }: Reply): boolean {
    return status === 202 || body.outcome === "commit_unknown" || body.error?.code === "commit_unknown"
}

async function poll(account: string, commandId: string, retryAfter: string | null = null): Promise<Body> {
    const path = `${account}/execution/commands/${encodeURIComponent(commandId)}`
    for (let attempt = 0; attempt < 8; attempt++) {
        if (retryAfter !== null || attempt) await sleep(delay(retryAfter))
        const response = await request("GET", path)
        if (!unknown(response)) return checked(response)
        retryAfter = response.retryAfter
    }
    throw new Error(`Outcome still unknown. Use order-status with command ID ${commandId}.`)
}

async function submit(accountId: string, symbol: string, side: string, volume: string): Promise<Body> {
    const account = orderAccount(accountId)
    if (!symbol.trim() || !["buy", "sell"].includes(side) || !/^(?:[1-9][0-9]*(?:\.[0-9]+)?|0\.[0-9]*[1-9][0-9]*)$/.test(volume)) {
        throw new Error("Supply a symbol, buy or sell, and a positive decimal volume.")
    }
    if (!process.env.FIVESOCKET_KEY) throw new Error("Set FIVESOCKET_KEY.")
    const key = randomUUID()
    const clientOrderId = `ex-${randomUUID().replaceAll("-", "").slice(0, 20)}`
    const body = { symbol, side, type: "market", volume, clientOrderId }
    console.error(`Submitting once. Client order ID ${clientOrderId}.`)
    let response: Reply
    try {
        response = await request("POST", `${account}/execution/orders`, body, key)
    } catch {
        throw new Error("Submission outcome unknown. Check Trade commands using the client order ID before taking further action.")
    }
    if (unknown(response)) {
        const commandId = response.body.commandId ?? response.body.error?.details?.commandId
        if (!commandId) {
            throw new Error("Submission outcome unknown and no command ID returned. Check Trade commands using the client order ID.")
        }
        console.error(`Command ID ${commandId}. Checking outcome.`)
        return poll(account, commandId, response.retryAfter ?? "2")
    }
    if (response.status >= 500) {
        throw new Error(`Submission returned HTTP ${response.status}. Check Trade commands using the client order ID before taking further action.`)
    }
    return checked(response)
}

async function main([example, ...args]: string[]) {
    switch (example) {
        case "balance":
        case "positions":
            return read("GET", `${readAccount}/${example}`)
        case "candles":
            return read("GET", `${readAccount}/candles?symbol=EURUSD&timeframe=H1&count=10`)
        case "history-export":
            return history()
        case "backtest":
            return read("POST", `${readAccount}/backtests`, backtest())
        case "server-check":
            return read("POST", "/server-verifications", { server: args[0] ?? "MetaQuotes-Demo" })
        case "server-status":
            if (!args[0]) throw new Error("Supply the server check request ID.")
            return read("GET", `/server-verifications/${encodeURIComponent(args[0])}`)
        case "order":
            if (args.length !== 5 || args[0] !== "--confirm-order") {
                throw new Error("Order requires --confirm-order ACCOUNT SYMBOL buy|sell VOLUME.")
            }
            return submit(args[1], args[2], args[3], args[4])
        case "order-status":
            if (args.length !== 2) throw new Error("Supply ACCOUNT and COMMAND_ID.")
            return poll(orderAccount(args[0]), args[1])
        default:
            throw new Error("Choose balance, positions, candles, history-export, backtest, server-check, server-status, order, or order-status.")
    }
}

const example = process.argv[2]
try {
    const result = await main(process.argv.slice(2))
    if (result) console.log(JSON.stringify(result, null, 2))
    if (["order", "order-status"].includes(example) && result?.outcome !== "accepted") {
        process.exitCode = 1
    }
} catch (error) {
    console.error(error instanceof Error ? error.message : "Request failed.")
    process.exitCode = 1
}
