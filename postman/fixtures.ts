export const at = "2026-12-16T00:00:00Z"
export const before = "2026-11-18T00:00:00Z"
export const commandId = "314afb31-b5ce-4778-9d81-93d445c85d98"
export const account = { accountId: "demo", login: "****0000", server: "FiveSocket-Demo", observedAt: at, latencyMs: 12 }
const clock = { serverClockOffsetSeconds: 7200, serverClockOffsetSource: "derived" }
const position = {
    id: "10003", symbol: "EURUSD", side: "buy", volume: "0.10", openPrice: "1.08420", currentPrice: "1.08655",
    profit: "23.50", openedAt: "2026-12-15T13:00:00Z", swap: "0.00", magic: "0",
}
const history = { ...account, ...clock, historySynced: true, settledThrough: at, nextCursor: null }
const trade = {
    id: "10012", orderId: "10011", positionId: "10001", symbol: "EURUSD", side: "buy", volume: "0.10",
    closePrice: "1.08642", profit: "22.20", commission: "-0.35", swap: "0.00", fee: "0.00", magic: "0",
    entry: "out", rawEntry: 1, reason: "client", rawReason: 0, closedAt: "2026-12-15T12:00:00Z",
}
const { side, closePrice, closedAt, ...dealFields } = trade
const { nextCursor, historySynced, settledThrough, serverClockOffsetSeconds, serverClockOffsetSource } = history
const recentTrades = { nextCursor, historySynced, settledThrough, serverClockOffsetSeconds, serverClockOffsetSource, data: [{ ...trade, side }] }
const deals = { ...history, data: [{ ...dealFields, type: "sell", rawType: 1, price: closePrice, time: closedAt }] }
const order = {
    id: "10011", positionId: "10001", symbol: "EURUSD", type: "sell", rawType: 1, state: "filled", rawState: 4,
    volumeInitial: "0.10", volumeCurrent: "0.00", priceOpen: "1.08642", setupAt: closedAt, doneAt: closedAt,
    magic: "0", reason: "client", rawReason: 0,
}
const balance = {
    ...account, balance: "10021.85", equity: "10045.35", currency: "USD", credit: "0.00", margin: "108.42",
    marginFree: "9936.93", profit: "23.50", leverage: "100", name: "Demo", company: "FiveSocket",
}
const instrument = {
    symbol: "EURUSD", description: "Euro vs US Dollar", digits: 5, point: "0.00001", contractSize: "100000",
    tickSize: "0.00001", tickValue: "1.00", currencyBase: "EUR", currencyProfit: "USD", currencyMargin: "EUR",
}
const listed = { id: "demo", login: account.login, server: account.server, status: "active", readOnly: true, createdAt: before }
const verification = {
    server: "MetaQuotes-Demo", status: "resolved", terminalBuild: null, region: "example",
    workerImageDigest: `sha256:${"0".repeat(64)}`, observedAt: at, latencyMs: 42,
}

const analytics = {
    accountId: "demo",
    source: {
        from: before, to: at, currency: "USD", dealsSynced: true, ordersSynced: true,
        dealsObservedAt: at, ordersObservedAt: at, tickValuesObservedAt: at,
    },
    reconciliation: {
        closedCount: 1, closedNet: 21.85, openCount: 0, openNet: 0, unmatchedCount: 0, unmatchedNet: 0,
        nonTradeNet: 10000, statementNet: 10021.85, carriedNet: 0,
    },
}
const pairedTrade = {
    positionId: "10001", entryDealId: "10002", exitDealId: "10012", symbol: "EURUSD", side: "buy",
    openedAt: "2026-12-15T10:00:00Z", closedAt, volume: 0.1, scaledIn: false, openPrice: 1.0842,
    closePrice: 1.08642, initialStopLoss: 1.0822, initialTakeProfit: 1.0882, profit: 22.20, commission: -0.35,
    swap: 0, fee: 0, netPnl: 21.85, intendedRiskAmount: 20, realizedRMultiple: 1.0925, plannedRMultiple: 2,
}
const propProgram = {
    firm: "ftmo", firmName: "FTMO", program: "ftmo_2_step", programName: "2-Step",
    lastVerified: "2026-11-18", sources: ["https://ftmo.com/en/trading-objectives/"],
}

export const responses: Record<string, unknown> = {
    AccountList: { data: [listed] },
    LinkedAccountCreated: { ...listed, id: "example-linked-account", server: "ExampleBroker-Demo", verified: { balance: "10000.00", equity: "10000.00", currency: "USD" } },
    Balance: balance,
    PositionsObservation: { ...account, ...clock, positions: [position] },
    TradesObservation: { ...history, data: [{ ...trade, side }] },
    DealsObservation: deals,
    OrdersObservation: { ...history, data: [order] },
    Snapshot: { ...account, ...clock, balance, positions: [position], recentTrades, historySynced: true, settledThrough: at },
    Candles: {
        ...account, serverClockOffsetSeconds: 7200, symbol: "EURUSD", timeframe: "H1", nextTo: null,
        data: [{ openTime: "2026-12-15T23:00:00Z", serverClockOffsetSeconds: 7200, open: "1.08620", high: "1.08686", low: "1.08606", close: "1.08655", tickVolume: "2987", spread: 12, realVolume: "0" }],
    },
    ServerVerification: verification,
    SymbolsObservation: { ...account, data: [instrument], missing: [] },
    QuotesObservation: { ...account, data: [{ symbol: "EURUSD", bid: "1.08653", ask: "1.08656", spreadPoints: 3, tickObservedAt: at, digits: 5, point: "0.00001", contractSize: "100000", tickSize: "0.00001", tickValue: "1.00", volumeMin: "0.01", volumeMax: "500", volumeStep: "0.01", tradeMode: 4, fillingMode: 1, orderMode: 127, stopsLevel: 0, freezeLevel: 0 }], missing: [] },
    ExecutionSymbolsObservation: {
        ...account, serverClockOffsetSeconds: 7200, missing: [], data: [{
            ...instrument, volumeMin: "0.01", volumeMax: "100.00", volumeStep: "0.01", bid: "1.08655",
            ask: "1.08667", swapLong: "-3.2", swapShort: "1.1", swapMode: 1, tripleRolloverDay: 3,
            marginInitial: "0", marginMaintenance: "0", marginHedged: "0", tradeCalcMode: 0, tickValueLoss: "1.00",
            spreadPoints: 12, fillingMode: 3, orderMode: 127, tradeMode: 4, tickObservedAt: at,
        }],
    },
    OrderStatusObservation: {
        ...account, serverClockOffsetSeconds: 7200, order, deals: deals.data, source: "history",
    },
    AccountExecutionConfiguration: { accountId: "demo", status: "disabled", symbols: [], updatedAt: at },
    WorkingOrdersObservation: { ...account, serverClockOffsetSeconds: 7200, data: [] },
    ExecutionCapabilitiesObservation: {
        ...account, tradeAllowed: false, tradeExpert: false, tradeMode: 0, marginMode: 2, fifoClose: false, limitOrders: 0,
    },
    PairedTrades: { ...analytics, calculated: { trades: [pairedTrade], nextOffset: null } },
    PerformanceSummary: {
        ...analytics, calculated: {
            count: 1, netPnl: 21.85, winRate: 1, profitFactor: null, expectancy: 21.85, sessions: [],
            maxDrawdown: 0, drawdowns: [], drawdownCount: 0, revengeCount: 0, revengeFlags: [],
        },
    },
    ExecutionAudit: {
        ...analytics, calculated: {
            trade: pairedTrade, timeframe: "M1", bars: 121, expectedMinutes: 121, coverage: "complete",
            mae: 0.0004, mfe: 0.0026, exitEfficiency: 0.8733,
        },
    },
    PropStatus: {
        ...account,
        program: {
            initialBalance: "10000.00", preset: {
                ...propProgram,
                resetClock: { timeZone: "Europe/Prague", hour: 0, minute: 0, basis: "firm_time" },
                dailyLoss: { percent: 5, percentOf: "initial_balance", anchor: "start_of_day_balance", sameDayProfit: "adds_room" },
                maxLoss: { type: "static", percent: 10, measure: "equity" },
                phases: [{ id: "challenge", name: "Challenge", profitTargetPercent: 10 }],
                unverified: ["Minimum trading days"],
            },
        },
        source: { balance: "10021.85", equity: "10045.35", currency: "USD", dealCount: 3, historyFrom: before, historySynced: true, serverClockOffsetSeconds: 7200 },
        calculated: {
            evaluatedAt: at, state: "ok", roomLeftToday: 523.50, bindingRule: "daily_loss",
            dailyLoss: {
                state: "ok", limit: 500, anchor: 10021.85, anchorBasis: "balance", anchorSource: "deal_history",
                floor: 9521.85, roomLeft: 523.50, usedPercent: 0, closedProfitToday: 0, floatingProfit: 23.50,
                lastResetAt: "2026-12-15T23:00:00Z", nextResetAt: "2026-12-16T23:00:00Z", resetClockSource: "preset_timezone",
            },
            maxLoss: {
                state: "ok", type: "static", limit: 1000, highWaterMark: 10000, highWaterMarkSource: "initial_balance",
                floor: 9000, lockedAtInitialBalance: false, roomLeft: 1045.35, usedPercent: 0,
            },
            profitTargets: [{ phase: "challenge", phaseName: "Challenge", targetPercent: 10, targetBalance: 11000, progress: 21.85, progressPercent: 2.185, remaining: 978.15, reached: false }],
            notes: [],
        },
    },
    BacktestRun: {
        accountId: "demo", login: account.login, server: account.server,
        source: {
            currency: "USD", leverage: 100, instrumentObservedAt: at, serverClockOffsetSeconds: 7200,
            instrument: {
                symbol: "EURUSD", point: 0.00001, contractSize: 100000, tickSize: 0.00001, tickValue: 1,
                volumeMin: 0.01, volumeMax: 100, volumeStep: 0.01, swapLong: -3.2, swapShort: 1.1, swapMode: 1, tripleRolloverDay: 3,
            },
        },
        calculated: {
            metadata: {
                symbol: "EURUSD", timeframe: "H1", from: before, to: at, bars: 480,
                firstBarTime: before, lastBarTime: "2026-12-15T23:00:00Z", currency: "USD",
                historicalSpread: "approximated", fillModel: "next_bar_open", intrabarOrder: "stop_before_target", commissionIncluded: false,
            },
            metrics: {
                trades: 2, wins: 1, losses: 1, winRate: 0.5, profitFactor: 1.8, grossProfit: 90, grossLoss: 50,
                netProfit: 40, returnPercent: 0.4, finalBalance: 10040, maxDrawdown: 50, maxDrawdownPercent: 0.5, averageNetR: 0.4,
            },
            costs: { spread: 3.2, swap: 0, commission: 0, total: 3.2 },
            skippedSignals: { position_open: 3, no_balance: 0, drawdown_halt: 0, lot_size: 0 },
            equityCurve: [{ time: before, balance: 10000 }, { time: closedAt, balance: 10040 }],
            assumptions: ["Spread is approximated from bar data."],
        },
        propOverlay: {
            ...propProgram, initialBalance: 10000, verdict: "neither", breach: null, profitTarget: null,
            smallestDailyLossMargin: 450, smallestMaxLossMargin: 950, daysEvaluated: 20, notes: [],
            limits: ["The rule check uses bar data."],
        },
    },
    NewsWindows: { source: "economic_calendar", asOf: at, status: "unconfigured", windows: [] },
}

export const commandOperations: Record<string, string> = {
    "Submit order": "order.submit",
    "Modify order": "order.modify",
    "Cancel order": "order.cancel",
    "Modify position protection": "position.modify",
    "Close position": "position.close",
}

export function commandExample(name: string, pending: boolean) {
    const operation = commandOperations[name] ?? "order.submit"
    const status = { "order.submit": "filled", "order.cancel": "canceled", "position.close": "filled" }[operation] ?? "modified"
    return {
        commandId, operation, status: pending ? "unknown" : status, outcome: pending ? "commit_unknown" : "accepted",
        retcode: pending ? null : 10009, retcodeExternal: null, retcodeDescription: pending ? "Outcome pending" : "Done",
        orderId: "10011", clientOrderId: "example-order-0001", volume: "0.01", price: "1.08655",
        recovered: name === "Check order command" && !pending, errorCode: null, observedAt: at, latencyMs: 42,
    }
}
