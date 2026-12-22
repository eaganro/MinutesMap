#!/usr/bin/env bash
# One-time AWS setup for a second Pi (see README.md, "Second Pi"). Run from the laptop with admin
# credentials, after pi/setup_alerts.sh. Safe to re-run. It doesn't create the access key, so that
# no secret ends up in a terminal log here; the last lines say how.
set -euo pipefail

region=us-east-1
table=PollerStatus
namespace=MinutesMap/PiPoller
main_user=minutesmap-nba-relay
backup_user=minutesmap-poller-backup

account=$(aws sts get-caller-identity --query Account --output text)
topic=$(aws sns create-topic --region "$region" --name minutesmap-pi-alerts --query TopicArn --output text)

# Provisioned at 1/1, which the always-free 25/25 covers. The two Pis use about two fifths of it.
if ! aws dynamodb describe-table --region "$region" --table-name "$table" >/dev/null 2>&1; then
  aws dynamodb create-table --region "$region" --table-name "$table" \
    --attribute-definitions AttributeName=pollerId,AttributeType=S \
    --key-schema AttributeName=pollerId,KeyType=HASH \
    --billing-mode PROVISIONED --provisioned-throughput ReadCapacityUnits=1,WriteCapacityUnits=1 >/dev/null
  aws dynamodb wait table-exists --region "$region" --table-name "$table"
fi

# Each Pi reads both items and writes only its own.
link_policy() {
  cat <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "dynamodb:GetItem",
      "Resource": "arn:aws:dynamodb:$region:$account:table/$table"
    },
    {
      "Effect": "Allow",
      "Action": "dynamodb:PutItem",
      "Resource": "arn:aws:dynamodb:$region:$account:table/$table",
      "Condition": {"ForAllValues:StringEquals": {"dynamodb:LeadingKeys": ["$1"]}}
    }
  ]
}
JSON
}

if ! aws iam get-user --user-name "$backup_user" >/dev/null 2>&1; then
  aws iam create-user --user-name "$backup_user" >/dev/null
fi
# The same S3 access as the main Pi.
s3_policy=$(aws iam get-user-policy --user-name "$main_user" --policy-name minutesmap-poller \
  --query PolicyDocument --output json)
aws iam put-user-policy --user-name "$backup_user" --policy-name minutesmap-poller --policy-document "$s3_policy"
aws iam put-user-policy --user-name "$backup_user" --policy-name minutesmap-poller-link --policy-document "$(link_policy backup)"
aws iam put-user-policy --user-name "$main_user" --policy-name minutesmap-poller-link --policy-document "$(link_policy main)"
aws iam put-user-policy --user-name "$backup_user" --policy-name minutesmap-poller-alerts --policy-document "$(cat <<JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "cloudwatch:PutMetricData",
      "Resource": "*",
      "Condition": {"StringEquals": {"cloudwatch:namespace": "$namespace"}}
    }
  ]
}
JSON
)"

alarm() {
  aws cloudwatch put-metric-alarm --region "$region" --namespace "$namespace" \
    --alarm-actions "$topic" --ok-actions "$topic" "$@"
}
alarm --alarm-name MinutesMap-Backup-Down \
  --alarm-description "No heartbeat from the backup Pi for an hour, so nothing would take over from the main one." \
  --metric-name BackupHeartbeat --statistic SampleCount --period 300 \
  --evaluation-periods 12 --datapoints-to-alarm 12 --threshold 1 \
  --comparison-operator LessThanThreshold --treat-missing-data breaching
alarm --alarm-name MinutesMap-Backup-In-Charge \
  --alarm-description "The backup Pi has taken over: the main one is down, offline or refused by the NBA." \
  --metric-name BackupInCharge --statistic Maximum --period 60 \
  --evaluation-periods 1 --threshold 1 \
  --comparison-operator GreaterThanOrEqualToThreshold --treat-missing-data notBreaching
alarm --alarm-name MinutesMap-Backup-Feed-Blocked \
  --alarm-description "The NBA CDN refused the backup Pi's scoreboard checks 3 times in a row." \
  --metric-name BackupFeedRefused --statistic Maximum --period 300 \
  --evaluation-periods 1 --threshold 3 \
  --comparison-operator GreaterThanOrEqualToThreshold --treat-missing-data notBreaching

echo "The table, IAM user and alarms are in place. For the backup Pi's credentials, run:"
echo "  aws iam create-access-key --user-name $backup_user"
echo "and save them on that Pi only, as the minutesmap-relay profile in ~/.aws/credentials."
