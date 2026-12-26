# Resources first made by hand in the console. Once these are in the state, this file can be deleted.

import {
  to = aws_apigatewayv2_integration.ws_connect
  id = "odqwcrxfof/72gmpyb"
}

import {
  to = aws_apigatewayv2_integration_response.ws_connect
  id = "odqwcrxfof/72gmpyb/zyqc6dc"
}

import {
  to = aws_apigatewayv2_route.ws_connect
  id = "odqwcrxfof/vxa1est"
}

import {
  to = aws_apigatewayv2_route_response.ws_connect
  id = "odqwcrxfof/vxa1est/6mmfwi"
}

import {
  to = aws_apigatewayv2_integration.ws_disconnect
  id = "odqwcrxfof/ljgjx16"
}

import {
  to = aws_apigatewayv2_route.ws_disconnect
  id = "odqwcrxfof/tp64459"
}

import {
  to = aws_lambda_permission.allow_apigw_ws_disconnect
  id = "ws-disconnect-handler/2437b80a-f6dd-579d-ac08-193cd7ac170c"
}

import {
  to = aws_cloudfront_cache_policy.nba_data
  id = "cff81036-bd3d-46a6-8956-eafed459cbae"
}

import {
  to = aws_cloudfront_origin_access_control.frontend
  id = "E1XIFOPBUJ5S25"
}

import {
  to = aws_cloudfront_origin_access_control.data
  id = "E3V205NEY044Q6"
}

import {
  to = aws_s3_bucket.logs_bucket
  id = "roryeagan.com-nba-logs"
}

import {
  to = aws_s3_bucket_public_access_block.private["data"]
  id = "roryeagan.com-nba-processed-data"
}

import {
  to = aws_s3_bucket_public_access_block.private["frontend"]
  id = "roryeagan.com-nba"
}

import {
  to = aws_s3_bucket_public_access_block.private["logs"]
  id = "roryeagan.com-nba-logs"
}

import {
  to = aws_s3_bucket_policy.cloudfront_read["data"]
  id = "roryeagan.com-nba-processed-data"
}

import {
  to = aws_s3_bucket_policy.cloudfront_read["frontend"]
  id = "roryeagan.com-nba"
}

import {
  to = aws_s3_bucket_policy.log_delivery
  id = "roryeagan.com-nba-logs"
}

import {
  to = aws_s3_bucket_cors_configuration.data_bucket
  id = "roryeagan.com-nba-processed-data"
}

import {
  to = aws_cloudwatch_log_group.websocket_execution
  id = "/aws/apigateway/odqwcrxfof/production"
}

import {
  to = aws_cloudwatch_log_group.websocket_access
  id = "/aws/apigateway/welcome"
}

import {
  to = aws_cloudwatch_log_delivery_source.cloudfront
  id = "CreatedByCloudFront-E27FQC8AKVWFV6-ACCESS_LOGS"
}

import {
  to = aws_cloudwatch_log_delivery_destination.cloudfront
  id = "CF-E27FQC8AKVWFV6-roryeagan-com-nba-logs-1761832306697"
}

import {
  to = aws_cloudwatch_log_delivery.cloudfront
  id = "PY3LADg1FoDxjlIh"
}

import {
  for_each = toset([
    "gameDateUpdates",
    "ws-disconnect-handler",
    "ws-joinDate-handler",
    "ws-joinGame-handler",
    "ws-sendGameUpdate-handler",
    "ws-unfollowDate-handler",
    "ws-unfollowGame-handler",
  ])
  to = aws_cloudwatch_log_group.lambda[each.value]
  id = "/aws/lambda/${each.value}"
}
