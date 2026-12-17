import { expect, test } from "bun:test"
import { runInNewContext } from "node:vm"
import collection from "../postman/fivesocket.postman_collection.json"

const writes = collection.item.at(-1)!.item.filter(item => item.request.method !== "GET")
const guid = "314afb31-b5ce-4778-9d81-93d445c85d98"

function runGuard(item: typeof writes[number], variables: Record<string, string>) {
    const headers = new Map()
    let skipped = false
    let body: string | undefined
    const pm = {
        variables: {
            get: (name: string) => variables[name],
            set: (name: string, value: string) => { variables[name] = value },
            replaceIn: (template: string) => template.replace("{{$guid}}", guid),
        },
        request: {
            headers: { upsert: ({ key, value }: { key: string; value: string }) => headers.set(key, value) },
            body: { update: (raw: string) => { body = raw } },
        },
        execution: { skipRequest: () => { skipped = true } },
    }
    try {
        runInNewContext(item.event![0].script.exec.join("\n"), { pm, console: { warn() {} } })
    } catch (error) {
        if (!skipped) throw error
    }
    return { skipped, headers, variables, body }
}

for (const item of writes) {
    test(`${item.name} requires matching confirmation and generates an idempotency key`, () => {
        expect(item.request.url.raw).toContain("{{confirmedWriteAccountId}}")
        expect(item.request.description).toContain("Warning")
        for (const invalid of ["", "demo", "DEMO", "replace-me"]) {
            const result = runGuard(item, { tradingAccountId: invalid, confirmTradingWrite: invalid })
            expect(result.skipped).toBe(true)
            expect(result.headers.size).toBe(0)
            expect(result.variables.confirmedWriteAccountId).toBe("replace-me")
        }
        expect(runGuard(item, { tradingAccountId: "broker-demo" }).skipped).toBe(true)
        const valid = runGuard(item, { tradingAccountId: "broker-demo", confirmTradingWrite: "broker-demo" })
        expect(valid.skipped).toBe(false)
        expect(valid.headers.get("Idempotency-Key")).toBe(guid)
        expect(valid.variables.confirmedWriteAccountId).toBe("broker-demo")
        expect(valid.variables.generatedClientOrderId).toMatch(/^ex-[a-f0-9]{20}$/)
    })
}


test("Link account requires confirmation and encodes credentials as JSON", () => {
    const item = collection.item[1].item.find(entry => entry.name === "Link account")!
    expect(runGuard(item, { confirmAccountWrite: "LINK" }).skipped).toBe(true)
    const result = runGuard(item, {
        confirmAccountWrite: "LINK", mt5Login: "000000", mt5Password: 'fake"password', serverName: "ExampleBroker-Demo",
    })
    expect(result.skipped).toBe(false)
    expect(JSON.parse(result.body!)).toEqual({ login: "000000", password: 'fake"password', server: "ExampleBroker-Demo" })
})

test("Disable account requires the linked account ID as confirmation", () => {
    const item = collection.item[1].item.find(entry => entry.name === "Disable account")!
    expect(runGuard(item, { linkedAccountId: "demo", confirmAccountWrite: "demo" }).skipped).toBe(true)
    expect(runGuard(item, { linkedAccountId: "broker-demo" }).skipped).toBe(true)
    const result = runGuard(item, { linkedAccountId: "broker-demo", confirmAccountWrite: "broker-demo" })
    expect(result.skipped).toBe(false)
    expect(result.variables.confirmedWriteAccountId).toBe("broker-demo")
})
