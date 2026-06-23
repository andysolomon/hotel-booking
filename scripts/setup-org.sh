#!/usr/bin/env bash
# Full, repeatable provisioning of the hotel-booking org from source.
# Usage: ORG=hotel-booking-xc ./scripts/setup-org.sh
#
# Order matters:
#   1. Deploy schema (objects/fields), permset, Apex guard FIRST.
#   2. Assign the permset (so the running user can see the fields).
#   3. Build the uiBundle — its graphql:schema/codegen step pulls the ORG's GraphQL
#      schema, which only includes our objects once step 1 is deployed.
#   4. Deploy the built uiBundle.
#   5. Seed demo data.
set -euo pipefail

ORG="${ORG:-hotel-booking-xc}"
BUNDLE_DIR="unpackaged/main/default/uiBundles/hotelBooking"
PERMSET="Hotel_App_Access"

echo "==> [0/5] Set project default org to $ORG (the uiBundle schema fetch uses it)"
sf config set target-org "$ORG"

echo "==> [1/5] Deploy settings, objects, permission set, Apex (trigger + guard + sharing)"
sf project deploy start -o "$ORG" \
  -d unpackaged/main/default/settings \
  -d force-app/main/default/objects \
  -d force-app/main/default/permissionsets \
  -d force-app/main/default/classes \
  -d force-app/main/default/triggers

echo "==> [2/5] Assign permission set $PERMSET to the running user"
sf org assign permset -o "$ORG" -n "$PERMSET" || echo "(permset may already be assigned)"

echo "==> [3/5] Build the uiBundle (graphql schema -> codegen -> vite build)"
( cd "$BUNDLE_DIR" && npm install --no-audit --no-fund \
  && npm run graphql:schema \
  && npm run graphql:codegen \
  && npm run build )

echo "==> [4/5] Deploy the uiBundle"
sf project deploy start -o "$ORG" -d "$BUNDLE_DIR"

echo "==> [5/5] Seed demo data (properties + rooms)"
sf apex run -o "$ORG" -f scripts/apex/seed-rung1.apex

echo "==> Done. Org $ORG provisioned."
