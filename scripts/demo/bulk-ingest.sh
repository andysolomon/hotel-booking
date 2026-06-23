#!/usr/bin/env bash
# RUNG 7 de-risk — Bulk API 2.0 ingest lifecycle via raw REST.
# These are the exact calls the Spring Boot service will make:
#   1. create job  -> 2. upload CSV  -> 3. UploadComplete  -> 4. poll  -> 5. results
# Auth here is the sf session (internal); the real service swaps in a JWT token.
set -euo pipefail
ORG="${ORG:-hotel-booking-xc}"
API="v66.0"
base="/services/data/$API/jobs/ingest"

echo "==> 1. create ingest job (Property__c insert, CSV)"
JOB=$(printf '{"object":"Property__c","operation":"insert","contentType":"CSV","lineEnding":"LF"}' \
  | sf api request rest "$base" --method POST --body - -o "$ORG" 2>/dev/null | jq -r '.id')
echo "    job id: $JOB"

echo "==> 2. upload CSV batch (text/csv)"
printf 'Name,City__c\nBulk Inn,Austin\nBulk Lodge,Denver\nBulk Resort,Miami\n' \
  | sf api request rest "$base/$JOB/batches" --method PUT -H "Content-Type: text/csv" --body - -o "$ORG" 2>/dev/null
echo "    uploaded"

echo "==> 3. mark UploadComplete"
printf '{"state":"UploadComplete"}' \
  | sf api request rest "$base/$JOB" --method PATCH --body - -o "$ORG" 2>/dev/null | jq -r '.state'

echo "==> 4. poll until JobComplete"
for i in $(seq 1 20); do
  STATE=$(sf api request rest "$base/$JOB" -o "$ORG" 2>/dev/null | jq -r '.state')
  echo "    poll $i: $STATE"
  [ "$STATE" = "JobComplete" ] && break
  [ "$STATE" = "Failed" ] || [ "$STATE" = "Aborted" ] && break
  sleep 2
done

echo "==> 5. results"
sf api request rest "$base/$JOB" -o "$ORG" 2>/dev/null \
  | jq '{state, numberRecordsProcessed, numberRecordsFailed}'
