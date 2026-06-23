#!/usr/bin/env bash
# RUNG 3 — reproduce the double-booking race.
#
# Fires TWO overlapping reservations for the SAME room CONCURRENTLY through the
# exact UI-API GraphQL create the Book page uses (Reservation__cCreate). With no
# overlap guard (rung 2) BOTH succeed — a double-booking. Run again after rung 4
# (Apex SELECT ... FOR UPDATE + half-open overlap) and exactly one should fail.
#
# Usage: ROOM_ID=<id> ORG=hotel-booking ./scripts/demo/rung3-double-booking.sh
set -euo pipefail

ORG="${ORG:-hotel-booking}"
ROOM_ID="${ROOM_ID:?set ROOM_ID to the Room__c id}"
API="v66.0"
ENDPOINT="/services/data/${API}/graphql"

MUTATION='mutation CreateReservation($input: Reservation__cCreateInput!) {
  uiapi { Reservation__cCreate(input: $input) { Record { Id Name { value } } } }
}'

# Two guests, same room, OVERLAPPING dates (half-open [in,out) collide on Sep 12).
fire() {
  local label="$1" checkin="$2" checkout="$3" out="$4"
  jq -nc --arg q "$MUTATION" --arg room "$ROOM_ID" \
        --arg ci "$checkin" --arg co "$checkout" \
    '{query:$q, variables:{input:{Reservation__c:{
        Room__c:$room, Check_In__c:$ci, Check_Out__c:$co,
        Status__c:"Confirmed", Total_Price__c:630}}}}' \
  | sf api request rest "$ENDPOINT" --method POST --body - -o "$ORG" > "$out" 2>/dev/null
  echo "[$label] done"
}

# Overlapping windows (override via env to test a fresh window post-fix).
A_IN="${A_IN:-2026-09-10}"; A_OUT="${A_OUT:-2026-09-13}"
B_IN="${B_IN:-2026-09-12}"; B_OUT="${B_OUT:-2026-09-15}"

echo "Firing two overlapping bookings on room $ROOM_ID CONCURRENTLY..."
fire "Guest-A $A_IN..$A_OUT" "$A_IN" "$A_OUT" /tmp/rung3-A.json &
PID_A=$!
fire "Guest-B $B_IN..$B_OUT" "$B_IN" "$B_OUT" /tmp/rung3-B.json &
PID_B=$!
wait $PID_A $PID_B

echo ""
echo "=== Guest-A response ==="; jq '.data.uiapi.Reservation__cCreate.Record, (.errors // "no errors")' /tmp/rung3-A.json
echo "=== Guest-B response ==="; jq '.data.uiapi.Reservation__cCreate.Record, (.errors // "no errors")' /tmp/rung3-B.json
