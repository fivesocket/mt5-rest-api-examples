#!/usr/bin/env bash
set -euo pipefail

root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
base=${FIVESOCKET_BASE_URL:-https://api.fivesocket.com}

fail() {
    printf '%s\n' "$*" >&2
    exit 1
}

encode() {
    jq -rn --arg value "$1" '$value | @uri'
}

request() {
    local method=$1 path=$2 data=${3-} key=${4-}
    local -a headers=(-H 'Accept: application/json, application/x-ndjson')
    local -a payload=()
    if [[ -n $data ]]; then
        headers+=(-H 'Content-Type: application/json')
        payload+=(--data-binary "$data")
    fi
    if [[ -n $key ]]; then
        headers+=(-H "Idempotency-Key: $key")
    fi
    http_status=$(printf 'Authorization: Bearer %s\n' "$FIVESOCKET_KEY" |
        curl -q --silent --show-error --max-time 215 --proto '=https,http' --globoff \
            -H @- "${headers[@]}" --request "$method" "${payload[@]}" \
            --dump-header "$scratch/headers" --output "$scratch/body" --write-out '%{http_code}' \
            "${base%/}/v1$path") || return
    retry_after=$(awk 'tolower($1)=="retry-after:" {gsub(/\r/,"",$2); value=$2} END {print value}' "$scratch/headers")
    response=$(cat "$scratch/body")
}

delay() {
    if [[ $1 =~ ^[0-9]+$ ]]; then
        sleep "$1"
    else
        sleep 2
    fi
}

checked() {
    local code
    code=$(jq -er 'if type == "object" then (.error.code // "incomplete") else error("Expected an object") end' <<< "$response") ||
        fail "HTTP $http_status returned an invalid response."
    if [[ $http_status != 20[013456789] || $code != incomplete ]]; then
        fail "HTTP $http_status: $code"
    fi
}

read_api() {
    local attempt
    for attempt in {1..8}; do
        request "$@"
        if [[ $http_status != 202 ]] || ! jq -e '.error.code == "account_warming"' <<< "$response" >/dev/null; then
            checked
            return
        fi
        if (( attempt < 8 )); then delay "$retry_after"; fi
    done
    fail "Account is still warming."
}

history() {
    local cursor='' path
    while true; do
        path="$account/history/export?dataset=deals&limit=100"
        if [[ -n $cursor ]]; then path+="&cursor=$(encode "$cursor")"; fi
        read_api GET "$path"
        jq -c '.data[]' <<< "$response"
        cursor=$(jq -r '.nextCursor // empty' <<< "$response")
        if [[ -z $cursor ]]; then return; fi
    done
}

server_check() {
    local request_id terminal
    if ! request "$@"; then
        response=$(cat "$scratch/body")
        http_status=000
    fi
    if awk 'tolower($0) ~ /^content-type: application\/x-ndjson/ {found=1} END {exit !found}' "$scratch/headers"; then
        terminal=$(jq -cR 'fromjson? | if .type == "result" then .verification elif .type == "error" then {error} else empty end' <<< "$response")
        if [[ -z $terminal ]]; then
            request_id=$(jq -rR 'fromjson? | select(.type == "pending") | .requestId' <<< "$response" | tail -n 1)
            if [[ -n $request_id ]]; then fail "Check incomplete. Use server-status $request_id."; fi
            fail "Server check ended before a result."
        fi
        response=$terminal
        http_status=200
    fi
    checked
    jq . <<< "$response"
}

order_account() {
    [[ $1 =~ ^[A-Za-z0-9_-]+$ && ${1,,} != demo && ${1,,} != replace-me ]] ||
        fail "Supply the ID of your own linked broker demo account."
    account="/accounts/$1"
}

unknown_outcome() {
    [[ $http_status == 202 ]] ||
        jq -e '.outcome == "commit_unknown" or .error.code == "commit_unknown"' <<< "$response" >/dev/null
}

poll() {
    local command_id=$1 wait=${2-} attempt
    for attempt in {1..8}; do
        if [[ -n $wait ]] || (( attempt > 1 )); then delay "$wait"; fi
        request GET "$account/execution/commands/$(encode "$command_id")"
        if ! unknown_outcome; then
            checked
            jq . <<< "$response"
            jq -e '.outcome == "accepted"' <<< "$response" >/dev/null
            return
        fi
        wait=$retry_after
    done
    fail "Outcome still unknown. Use order-status with command ID $command_id."
}

submit() {
    local symbol=$1 side=$2 volume=$3 key client_id data command_id
    [[ -n ${symbol//[[:space:]]/} && $side =~ ^(buy|sell)$ &&
        $volume =~ ^([1-9][0-9]*(\.[0-9]+)?|0\.[0-9]*[1-9][0-9]*)$ ]] ||
        fail "Supply a symbol, buy or sell, and a positive decimal volume."
    key=$(openssl rand -hex 16)
    client_id="ex-$(openssl rand -hex 10)"
    data=$(jq -cn --arg symbol "$symbol" --arg side "$side" --arg volume "$volume" --arg id "$client_id" \
        '{symbol:$symbol,side:$side,type:"market",volume:$volume,clientOrderId:$id}')
    printf 'Submitting once. Client order ID %s.\n' "$client_id" >&2
    if ! request POST "$account/execution/orders" "$data" "$key" || ! jq -e 'type == "object"' <<< "$response" >/dev/null; then
        fail "Submission outcome unknown. Check Trade commands using the client order ID before taking further action."
    fi
    if unknown_outcome; then
        command_id=$(jq -r '.commandId // .error.details.commandId // empty' <<< "$response")
        [[ -n $command_id ]] ||
            fail "Submission outcome unknown and no command ID returned. Check Trade commands using the client order ID."
        printf 'Command ID %s. Checking outcome.\n' "$command_id" >&2
        poll "$command_id" "${retry_after:-2}"
        return
    fi
    if [[ $http_status == 5?? ]]; then
        fail "Submission returned HTTP $http_status. Check Trade commands using the client order ID before taking further action."
    fi
    checked
    jq . <<< "$response"
    jq -e '.outcome == "accepted"' <<< "$response" >/dev/null
}

if [[ ${1-} == order ]]; then
    [[ $# == 6 && $2 == --confirm-order ]] ||
        fail "Order requires --confirm-order ACCOUNT SYMBOL buy|sell VOLUME."
    order_account "$3"
fi

[[ -n ${FIVESOCKET_KEY-} ]] || fail "Set FIVESOCKET_KEY."
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
touch "$scratch/headers" "$scratch/body"

case ${1-} in
    order)
        submit "$4" "$5" "$6"
        ;;
    order-status)
        [[ $# == 3 ]] || fail "Supply ACCOUNT and COMMAND_ID."
        order_account "$2"
        poll "$3"
        ;;
    server-check)
        server_check POST /server-verifications "$(jq -cn --arg name "${2:-MetaQuotes-Demo}" '{server:$name}')"
        ;;
    server-status)
        [[ $# == 2 ]] || fail "Supply the server check request ID."
        server_check GET "/server-verifications/$(encode "$2")"
        ;;
    balance|positions|candles|history-export|backtest)
        account="/accounts/$(encode "${FIVESOCKET_ACCOUNT_ID:-demo}")"
        case $1 in
            balance|positions) read_api GET "$account/$1" ;;
            candles) read_api GET "$account/candles?symbol=EURUSD&timeframe=H1&count=10" ;;
            history-export) history; exit ;;
            backtest)
                data=$(jq -c '
                    (now | strftime("%Y-%m-%dT00:00:00Z") | fromdateiso8601) as $end
                    | .rule.to = ($end | todateiso8601)
                    | .rule.from = ($end - 28*86400 | todateiso8601)
                ' "$root/examples/backtest.json")
                read_api POST "$account/backtests" "$data"
                ;;
        esac
        jq . <<< "$response"
        ;;
    *)
        fail "Choose balance, positions, candles, history-export, backtest, server-check, server-status, order, or order-status."
        ;;
esac
