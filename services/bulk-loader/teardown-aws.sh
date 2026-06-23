#!/usr/bin/env bash
# Remove everything deploy-aws.sh created (stop the App Runner billing).
# Run from repo root: ./services/bulk-loader/teardown-aws.sh
set -uo pipefail

REGION=us-east-1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REPO=hotel-bulk-loader
BUCKET="hotel-bulk-loader-build-$ACCOUNT"
CB_ROLE=hotel-bulk-loader-codebuild-role
CB_PROJECT=hotel-bulk-loader-build
AR_ROLE=hotel-bulk-loader-apprunner-ecr-role
AR_SERVICE=hotel-bulk-loader

echo "==> App Runner service"
ARN=$(aws apprunner list-services --region "$REGION" --query "ServiceSummaryList[?ServiceName=='$AR_SERVICE'].ServiceArn" --output text)
[ -n "$ARN" ] && aws apprunner delete-service --region "$REGION" --service-arn "$ARN" >/dev/null && echo "    deleting $ARN" || echo "    none"

echo "==> CodeBuild project"
aws codebuild delete-project --name "$CB_PROJECT" --region "$REGION" 2>/dev/null && echo "    deleted" || echo "    none"

echo "==> ECR repo (force)"
aws ecr delete-repository --repository-name "$REPO" --region "$REGION" --force 2>/dev/null && echo "    deleted" || echo "    none"

echo "==> S3 bucket"
aws s3 rb "s3://$BUCKET" --force 2>/dev/null && echo "    deleted" || echo "    none"

echo "==> IAM roles"
aws iam delete-role-policy --role-name "$CB_ROLE" --policy-name inline 2>/dev/null
aws iam delete-role --role-name "$CB_ROLE" 2>/dev/null && echo "    deleted $CB_ROLE" || echo "    $CB_ROLE none"
aws iam detach-role-policy --role-name "$AR_ROLE" --policy-arn arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess 2>/dev/null
aws iam delete-role --role-name "$AR_ROLE" 2>/dev/null && echo "    deleted $AR_ROLE" || echo "    $AR_ROLE none"

echo "==> Done (App Runner deletion finalizes in ~1 min)."
