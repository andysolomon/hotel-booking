#!/usr/bin/env bash
# Rung 7 deploy — build via CodeBuild, push to ECR, run on App Runner. Idempotent.
# Run from repo root: ./services/bulk-loader/deploy-aws.sh
set -euo pipefail

REGION=us-east-1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REPO=hotel-bulk-loader
REGISTRY="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
ECR_URI="$REGISTRY/$REPO"
BUCKET="hotel-bulk-loader-build-$ACCOUNT"
SRCKEY="source.zip"
CB_ROLE=hotel-bulk-loader-codebuild-role
CB_PROJECT=hotel-bulk-loader-build
AR_ROLE=hotel-bulk-loader-apprunner-ecr-role
AR_SERVICE=hotel-bulk-loader

echo "==> ECR repo"
aws ecr describe-repositories --repository-names "$REPO" --region "$REGION" >/dev/null 2>&1 \
  || aws ecr create-repository --repository-name "$REPO" --region "$REGION" >/dev/null
echo "    $ECR_URI"

echo "==> S3 source bucket + zip"
aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null || aws s3 mb "s3://$BUCKET" --region "$REGION" >/dev/null
rm -f /tmp/bulk-src.zip
( cd services/bulk-loader && zip -qr /tmp/bulk-src.zip pom.xml src Dockerfile buildspec.yml )
aws s3 cp /tmp/bulk-src.zip "s3://$BUCKET/$SRCKEY" >/dev/null
echo "    s3://$BUCKET/$SRCKEY"

echo "==> CodeBuild IAM role"
if ! aws iam get-role --role-name "$CB_ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$CB_ROLE" \
    --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"codebuild.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam put-role-policy --role-name "$CB_ROLE" --policy-name inline --policy-document "{
    \"Version\":\"2012-10-17\",\"Statement\":[
      {\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogGroup\",\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"*\"},
      {\"Effect\":\"Allow\",\"Action\":[\"s3:GetObject\"],\"Resource\":\"arn:aws:s3:::$BUCKET/*\"},
      {\"Effect\":\"Allow\",\"Action\":[\"ecr:GetAuthorizationToken\"],\"Resource\":\"*\"},
      {\"Effect\":\"Allow\",\"Action\":[\"ecr:BatchCheckLayerAvailability\",\"ecr:InitiateLayerUpload\",\"ecr:UploadLayerPart\",\"ecr:CompleteLayerUpload\",\"ecr:PutImage\",\"ecr:BatchGetImage\"],\"Resource\":\"arn:aws:ecr:$REGION:$ACCOUNT:repository/$REPO\"}
    ]}" >/dev/null
  echo "    created $CB_ROLE (waiting 10s for propagation)"; sleep 10
else
  echo "    exists"
fi
CB_ROLE_ARN=$(aws iam get-role --role-name "$CB_ROLE" --query 'Role.Arn' --output text)

echo "==> CodeBuild project"
# Shorthand --environment can't carry nested environmentVariables JSON, so use a config file.
cat > /tmp/cb-project.json <<JSON
{
  "name": "$CB_PROJECT",
  "source": { "type": "S3", "location": "$BUCKET/$SRCKEY" },
  "artifacts": { "type": "NO_ARTIFACTS" },
  "environment": {
    "type": "LINUX_CONTAINER",
    "image": "aws/codebuild/standard:7.0",
    "computeType": "BUILD_GENERAL1_SMALL",
    "privilegedMode": true,
    "environmentVariables": [
      { "name": "ECR_REGISTRY", "value": "$REGISTRY" },
      { "name": "ECR_REPO_URI", "value": "$ECR_URI" }
    ]
  },
  "serviceRole": "$CB_ROLE_ARN"
}
JSON
if aws codebuild batch-get-projects --names "$CB_PROJECT" --query 'projects[0].name' --output text 2>/dev/null | grep -q "$CB_PROJECT"; then
  aws codebuild update-project --region "$REGION" --cli-input-json file:///tmp/cb-project.json >/dev/null
else
  aws codebuild create-project --region "$REGION" --cli-input-json file:///tmp/cb-project.json >/dev/null
fi
echo "    $CB_PROJECT"

echo "==> start build + poll"
BUILD_ID=$(aws codebuild start-build --project-name "$CB_PROJECT" --region "$REGION" --query 'build.id' --output text)
echo "    build: $BUILD_ID"
while true; do
  P=$(aws codebuild batch-get-builds --ids "$BUILD_ID" --region "$REGION" --query 'builds[0].buildStatus' --output text)
  echo "    status: $P"
  [ "$P" = "SUCCEEDED" ] && break
  if [ "$P" != "IN_PROGRESS" ]; then echo "BUILD FAILED ($P)"; exit 1; fi
  sleep 10
done

echo "==> App Runner ECR-access role"
if ! aws iam get-role --role-name "$AR_ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$AR_ROLE" \
    --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"build.apprunner.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name "$AR_ROLE" \
    --policy-arn arn:aws:iam::aws:policy/service-role/AWSAppRunnerServicePolicyForECRAccess >/dev/null
  echo "    created $AR_ROLE (waiting 10s)"; sleep 10
else
  echo "    exists"
fi
AR_ROLE_ARN=$(aws iam get-role --role-name "$AR_ROLE" --query 'Role.Arn' --output text)

echo "==> App Runner service"
cat > /tmp/ar-source.json <<JSON
{
  "ImageRepository": {
    "ImageIdentifier": "$ECR_URI:latest",
    "ImageRepositoryType": "ECR",
    "ImageConfiguration": {
      "Port": "8080",
      "RuntimeEnvironmentVariables": {
        "SF_LOGIN_URL": "https://login.salesforce.com",
        "SF_API_VERSION": "v66.0"
      }
    }
  },
  "AutoDeploymentsEnabled": false,
  "AuthenticationConfiguration": { "AccessRoleArn": "$AR_ROLE_ARN" }
}
JSON

EXISTING=$(aws apprunner list-services --region "$REGION" --query "ServiceSummaryList[?ServiceName=='$AR_SERVICE'].ServiceArn" --output text)
if [ -n "$EXISTING" ]; then
  echo "    updating $AR_SERVICE"
  aws apprunner update-service --region "$REGION" --service-arn "$EXISTING" \
    --source-configuration file:///tmp/ar-source.json >/dev/null
  ARN="$EXISTING"
else
  ARN=$(aws apprunner create-service --region "$REGION" --service-name "$AR_SERVICE" \
    --source-configuration file:///tmp/ar-source.json \
    --instance-configuration "Cpu=1024,Memory=2048" \
    --health-check-configuration "Protocol=HTTP,Path=/actuator/health,Interval=10,Timeout=5,HealthyThreshold=1,UnhealthyThreshold=5" \
    --query 'Service.ServiceArn' --output text)
fi
echo "    service: $ARN"

echo "==> wait for RUNNING"
while true; do
  S=$(aws apprunner describe-service --region "$REGION" --service-arn "$ARN" --query 'Service.Status' --output text)
  echo "    status: $S"
  [ "$S" = "RUNNING" ] && break
  case "$S" in CREATE_FAILED|DELETE_FAILED|*FAILED) echo "APP RUNNER FAILED ($S)"; exit 1;; esac
  sleep 15
done
URL=$(aws apprunner describe-service --region "$REGION" --service-arn "$ARN" --query 'Service.ServiceUrl' --output text)
echo "==> LIVE: https://$URL  (health: https://$URL/actuator/health)"
