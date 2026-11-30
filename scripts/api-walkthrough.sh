#!/usr/bin/env bash
# P5 API walkthrough (learner-01). Plays the reference game over HTTP against a running serve and shows
# every response with its headers, followed by an independent GET after each rejection.
#
#   bash scripts/api-walkthrough.sh [BASE_URL] [REQUEST_ID_PREFIX]
#   bash scripts/api-walkthrough.sh http://127.0.0.1:5055 p5-demo
#
# Each request sends a fixed X-Request-Id (<prefix>-NN-...), so rejected requests can be found again in
# <workspace>/api.log with: grep '<prefix>-04-wall' <workspace>/api.log
# Needs: curl. Exit status is nonzero if any expected status code is not returned.
set -u
BASE="${1:-http://127.0.0.1:5055}"
PREFIX="${2:-p5-demo}"
FAILURES=0

call() { # call <expected-status> <request-id> <method> <path> [json-body]
  local expected="$1" rid="$2" method="$3" path="$4" body="${5-}"
  echo
  echo "### $method $path  (X-Request-Id: $rid)${body:+  body: $body}"
  local out
  if [ -n "$body" ]; then
    out=$(curl -s -i -X "$method" -H 'Content-Type: application/json' -H "X-Request-Id: $rid" --data-raw "$body" "$BASE$path")
  else
    out=$(curl -s -i -X "$method" -H "X-Request-Id: $rid" "$BASE$path")
  fi
  printf '%s\n' "$out" | tr -d '\r' | grep -iE '^(HTTP/|location:|x-request-id:|x-lab-release:|x-lab-environment:)'
  LAST_BODY=$(printf '%s\n' "$out" | tr -d '\r' | sed '1,/^$/d')
  printf '%s\n' "$LAST_BODY"
  local status
  status=$(printf '%s\n' "$out" | head -1 | awk '{print $2}')
  if [ "$status" = "$expected" ]; then echo "-> ok   expected $expected"; else echo "-> FAIL expected $expected, got $status"; FAILURES=$((FAILURES + 1)); fi
}

echo "P5 API walkthrough against $BASE (request IDs $PREFIX-NN-*)"
call 201 "$PREFIX-01-create" POST /api/sessions '{"boardId":"reference"}'
ID=$(printf '%s' "$LAST_BODY" | grep -o '"sessionId":"[^"]*"' | cut -d'"' -f4)
echo "session ID: $ID"

call 200 "$PREFIX-02-east" POST "/api/sessions/$ID/actions" '{"type":"move","direction":"east"}'
call 200 "$PREFIX-03-get" GET "/api/sessions/$ID"
CONFIRMED="$LAST_BODY"

echo; echo "== Rejections: each is followed by an independent GET that must equal the confirmed envelope"
call 409 "$PREFIX-04-wall" POST "/api/sessions/$ID/actions" '{"type":"move","direction":"south"}'
call 200 "$PREFIX-05-get-after-wall" GET "/api/sessions/$ID"
[ "$LAST_BODY" = "$CONFIRMED" ] && echo "-> ok   GET unchanged after the wall" || { echo "-> FAIL GET changed after the wall"; FAILURES=$((FAILURES + 1)); }
call 400 "$PREFIX-06-malformed" POST "/api/sessions/$ID/actions" '{'
call 200 "$PREFIX-07-get-after-malformed" GET "/api/sessions/$ID"
[ "$LAST_BODY" = "$CONFIRMED" ] && echo "-> ok   GET unchanged after malformed JSON" || { echo "-> FAIL GET changed after malformed JSON"; FAILURES=$((FAILURES + 1)); }

echo; echo "== Finish the game: East, South, South (from (1,0)) wins with score 10"
call 200 "$PREFIX-08-east" POST "/api/sessions/$ID/actions" '{"type":"move","direction":"east"}'
call 200 "$PREFIX-09-south" POST "/api/sessions/$ID/actions" '{"type":"move","direction":"south"}'
call 200 "$PREFIX-10-south" POST "/api/sessions/$ID/actions" '{"type":"move","direction":"south"}'
WON="$LAST_BODY"
call 409 "$PREFIX-11-after-win" POST "/api/sessions/$ID/actions" '{"type":"move","direction":"west"}'
call 200 "$PREFIX-12-get-after-win" GET "/api/sessions/$ID"
[ "$LAST_BODY" = "$WON" ] && echo "-> ok   GET unchanged after the completed-session action" || { echo "-> FAIL GET changed after the completed-session action"; FAILURES=$((FAILURES + 1)); }

echo; echo "== Hint for the completed session (advice only; never changes state)"
call 200 "$PREFIX-13-hint" POST "/api/sessions/$ID/hint" '{}'
call 200 "$PREFIX-14-get-after-hint" GET "/api/sessions/$ID"
[ "$LAST_BODY" = "$WON" ] && echo "-> ok   GET unchanged after the hint" || { echo "-> FAIL GET changed after the hint"; FAILURES=$((FAILURES + 1)); }

echo
echo "session $ID"
if [ "$FAILURES" -eq 0 ]; then echo "PASS api walkthrough"; else echo "FAIL api walkthrough ($FAILURES)"; fi
exit "$FAILURES"
