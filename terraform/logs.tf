# ---------------------------------------------------------
# LOG GROUPS
# ---------------------------------------------------------

# Lambda writes to /aws/lambda/<function name>.
resource "aws_cloudwatch_log_group" "lambda" {
  for_each = toset([
    aws_lambda_function.game_date_updates.function_name,
    aws_lambda_function.ws_disconnect.function_name,
    aws_lambda_function.ws_join_date.function_name,
    aws_lambda_function.ws_join_game.function_name,
    aws_lambda_function.ws_send_update.function_name,
    aws_lambda_function.ws_unfollow_date.function_name,
    aws_lambda_function.ws_unfollow_game.function_name,
  ])

  name = "/aws/lambda/${each.value}"
}

# API Gateway writes its execution log to this fixed name.
resource "aws_cloudwatch_log_group" "websocket_execution" {
  name = "/aws/apigateway/${aws_apigatewayv2_api.websocket_api.id}/production"
}

resource "aws_cloudwatch_log_group" "websocket_access" {
  name = "/aws/apigateway/welcome"
}

# ---------------------------------------------------------
# CLOUDFRONT ACCESS LOGS
# ---------------------------------------------------------
resource "aws_cloudwatch_log_delivery_source" "cloudfront" {
  name         = "CreatedByCloudFront-${aws_cloudfront_distribution.main.id}-ACCESS_LOGS"
  log_type     = "ACCESS_LOGS"
  resource_arn = aws_cloudfront_distribution.main.arn
}

resource "aws_cloudwatch_log_delivery_destination" "cloudfront" {
  name          = "CF-${aws_cloudfront_distribution.main.id}-roryeagan-com-nba-logs-1761832306697"
  output_format = "json"

  delivery_destination_configuration {
    destination_resource_arn = aws_s3_bucket.logs_bucket.arn
  }
}

resource "aws_cloudwatch_log_delivery" "cloudfront" {
  delivery_source_name     = aws_cloudwatch_log_delivery_source.cloudfront.name
  delivery_destination_arn = aws_cloudwatch_log_delivery_destination.cloudfront.arn

  record_fields = [
    "date", "time", "x-edge-location", "sc-bytes", "c-ip", "cs-method", "cs(Host)", "cs-uri-stem",
    "sc-status", "cs(Referer)", "cs(User-Agent)", "cs-uri-query", "cs(Cookie)", "x-edge-result-type",
    "x-edge-request-id", "x-host-header", "cs-protocol", "cs-bytes", "time-taken", "x-forwarded-for",
    "ssl-protocol", "ssl-cipher", "x-edge-response-result-type", "cs-protocol-version", "fle-status",
    "fle-encrypted-fields", "c-port", "time-to-first-byte", "x-edge-detailed-result-type",
    "sc-content-type", "sc-content-len", "sc-range-start", "sc-range-end",
  ]

  s3_delivery_configuration = [{
    enable_hive_compatible_path = false
    suffix_path                 = "AWSLogs/{account-id}/CloudFront/"
  }]
}
