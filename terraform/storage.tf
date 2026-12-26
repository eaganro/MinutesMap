# storage.tf

# ---------------------------------------------------------
# S3 BUCKETS
# ---------------------------------------------------------

# 1. The Data Bucket
resource "aws_s3_bucket" "data_bucket" {
  bucket = "roryeagan.com-nba-processed-data"
}

resource "aws_s3_bucket_notification" "data_bucket_trigger" {
  bucket = aws_s3_bucket.data_bucket.id

  lambda_function {
    lambda_function_arn = aws_lambda_function.ws_send_update.arn
    events              = ["s3:ObjectCreated:*"]
    
    # Filter to only trigger on relevant files to save costs/invocations
    filter_prefix       = "data/"
    filter_suffix       = ".json.gz"
  }

  lambda_function {
    lambda_function_arn = aws_lambda_function.game_date_updates.arn
    events              = ["s3:ObjectCreated:*"]
    filter_prefix       = "schedule/"
    filter_suffix       = ".json.gz"
  }

  depends_on = [
    aws_lambda_permission.allow_s3_trigger,
    aws_lambda_permission.allow_s3_game_date_updates,
  ]
}

# 2. The Frontend Hosting Bucket
resource "aws_s3_bucket" "frontend_bucket" {
  bucket = "roryeagan.com-nba"
}

# 3. CloudFront access logs (see logs.tf)
resource "aws_s3_bucket" "logs_bucket" {
  bucket = "roryeagan.com-nba-logs"
}

# ---------------------------------------------------------
# BUCKET ACCESS
# ---------------------------------------------------------

# Nothing is public: the site and its data are only readable through CloudFront.
resource "aws_s3_bucket_public_access_block" "private" {
  for_each = {
    data     = aws_s3_bucket.data_bucket.id
    frontend = aws_s3_bucket.frontend_bucket.id
    logs     = aws_s3_bucket.logs_bucket.id
  }

  bucket                  = each.value
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_policy" "cloudfront_read" {
  for_each = {
    data     = aws_s3_bucket.data_bucket
    frontend = aws_s3_bucket.frontend_bucket
  }

  bucket = each.value.id
  policy = jsonencode({
    Version = "2008-10-17"
    Id      = "PolicyForCloudFrontPrivateContent"
    Statement = [
      {
        Sid       = "AllowCloudFrontServicePrincipal"
        Effect    = "Allow"
        Principal = { Service = "cloudfront.amazonaws.com" }
        Action    = "s3:GetObject"
        Resource  = "${each.value.arn}/*"
        Condition = {
          StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.main.arn }
        }
      }
    ]
  })
}

resource "aws_s3_bucket_policy" "log_delivery" {
  bucket = aws_s3_bucket.logs_bucket.id
  policy = jsonencode({
    Version = "2012-10-17"
    Id      = "AWSLogDeliveryWrite20150319"
    Statement = [
      {
        Sid       = "AWSLogDeliveryWrite1"
        Effect    = "Allow"
        Principal = { Service = "delivery.logs.amazonaws.com" }
        Action    = "s3:PutObject"
        Resource  = "${aws_s3_bucket.logs_bucket.arn}/AWSLogs/${data.aws_caller_identity.current.account_id}/CloudFront/*"
        Condition = {
          StringEquals = {
            "aws:SourceAccount" = data.aws_caller_identity.current.account_id
            "s3:x-amz-acl"      = "bucket-owner-full-control"
          }
          ArnLike = { "aws:SourceArn" = aws_cloudwatch_log_delivery_source.cloudfront.arn }
        }
      }
    ]
  })
}

resource "aws_s3_bucket_cors_configuration" "data_bucket" {
  bucket = aws_s3_bucket.data_bucket.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["GET", "HEAD"]
    allowed_origins = ["https://teams.minutesmap.com", "http://localhost:5173"]
    expose_headers  = ["ETag", "Content-Length"]
    max_age_seconds = 600
  }

  # The live rule also has an origin for local testing, which stays out of this public repo.
  lifecycle {
    ignore_changes = [cors_rule]
  }
}
