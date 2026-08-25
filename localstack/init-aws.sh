#!/bin/bash
set -e

REGION="${AWS_DEFAULT_REGION:-us-east-1}"
TOPIC_NAME="round-settled"
QUEUE_NAME="leaderboard-queue"

TOPIC_ARN=$(awslocal sns create-topic --name "$TOPIC_NAME" --output text --query 'TopicArn')
QUEUE_URL=$(awslocal sqs create-queue --queue-name "$QUEUE_NAME" --output text --query 'QueueUrl')
QUEUE_ARN=$(awslocal sqs get-queue-attributes --queue-url "$QUEUE_URL" --attribute-names QueueArn --output text --query 'Attributes.QueueArn')

awslocal sns subscribe \
  --topic-arn "$TOPIC_ARN" \
  --protocol sqs \
  --notification-endpoint "$QUEUE_ARN" \
  --attributes RawMessageDelivery=true

echo "ready: topic=$TOPIC_ARN queue=$QUEUE_URL"
