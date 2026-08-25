#!/bin/bash
set -e

REGION="${AWS_DEFAULT_REGION:-us-east-1}"
TOPIC_NAME="round-settled"
QUEUE_NAME="leaderboard-queue"
DLQ_NAME="leaderboard-dlq"
MAX_RECEIVE_COUNT="${SQS_MAX_RECEIVE_COUNT:-3}"

TOPIC_ARN=$(awslocal sns create-topic --name "$TOPIC_NAME" --output text --query 'TopicArn')

DLQ_URL=$(awslocal sqs create-queue --queue-name "$DLQ_NAME" --output text --query 'QueueUrl')
DLQ_ARN=$(awslocal sqs get-queue-attributes --queue-url "$DLQ_URL" --attribute-names QueueArn --output text --query 'Attributes.QueueArn')

QUEUE_URL=$(awslocal sqs create-queue --queue-name "$QUEUE_NAME" --output text --query 'QueueUrl')
QUEUE_ARN=$(awslocal sqs get-queue-attributes --queue-url "$QUEUE_URL" --attribute-names QueueArn --output text --query 'Attributes.QueueArn')

REDRIVE_FILE=$(mktemp)
cat > "$REDRIVE_FILE" <<JSON
{
  "RedrivePolicy": "{\"deadLetterTargetArn\":\"$DLQ_ARN\",\"maxReceiveCount\":\"$MAX_RECEIVE_COUNT\"}"
}
JSON

awslocal sqs set-queue-attributes \
  --queue-url "$QUEUE_URL" \
  --attributes "file://$REDRIVE_FILE"

rm -f "$REDRIVE_FILE"

awslocal sns subscribe \
  --topic-arn "$TOPIC_ARN" \
  --protocol sqs \
  --notification-endpoint "$QUEUE_ARN" \
  --attributes RawMessageDelivery=true

echo "ready: topic=$TOPIC_ARN queue=$QUEUE_URL dlq=$DLQ_URL maxReceiveCount=$MAX_RECEIVE_COUNT"
