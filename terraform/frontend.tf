# frontend.tf

resource "aws_cloudfront_function" "spa_rewrite" {
  name    = "minutesmap-spa-rewrite"
  runtime = "cloudfront-js-1.0"
  comment = "Rewrite SPA routes to /index.html"
  publish = true
  code    = <<EOF
function handler(event) {
  var request = event.request;
  var uri = request.uri;
  var host = request.headers.host && request.headers.host.value ? request.headers.host.value : '';

  function buildQueryString(query) {
    if (!query) {
      return '';
    }

    var parts = [];
    for (var key in query) {
      if (!Object.prototype.hasOwnProperty.call(query, key)) {
        continue;
      }
      var entry = query[key];
      if (!entry) {
        continue;
      }
      if (entry.multiValue && entry.multiValue.length > 0) {
        for (var i = 0; i < entry.multiValue.length; i++) {
          var mv = entry.multiValue[i];
          if (mv && mv.value !== undefined) {
            parts.push(key + '=' + mv.value);
          }
        }
        continue;
      }
      if (entry.value !== undefined) {
        parts.push(key + '=' + entry.value);
      } else {
        parts.push(key);
      }
    }

    return parts.length ? '?' + parts.join('&') : '';
  }

  if (host === 'www.minutesmap.com') {
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: {
        location: {
          value: 'https://minutesmap.com' + uri + buildQueryString(request.querystring)
        }
      }
    };
  }

  if (uri.startsWith('/data/') || uri.startsWith('/schedule/')) {
    return request;
  }

  if (uri === '/privacy' || uri === '/privacy/') {
    request.uri = '/privacy/index.html';
    return request;
  }

  if (uri === '/about' || uri === '/about/') {
    request.uri = '/about/index.html';
    return request;
  }

  if (uri.startsWith('/static-pages/')) {
    return request;
  }

  if (uri.indexOf('.') !== -1) {
    return request;
  }

  request.uri = '/index.html';
  return request;
}
EOF
}

resource "aws_cloudfront_function" "posthog_rewrite" {
  name    = "minutesmap-posthog-rewrite"
  runtime = "cloudfront-js-1.0"
  comment = "Rewrite /ph/* to /* for PostHog proxy"
  publish = true
  code    = <<EOF
function handler(event) {
  var request = event.request;

  if (request.uri === '/ph') {
    request.uri = '/';
    return request;
  }

  if (request.uri.startsWith('/ph/')) {
    request.uri = request.uri.slice(3);
  }

  return request;
}
EOF
}

resource "aws_cloudfront_cache_policy" "posthog_no_cache" {
  name        = "minutesmap-posthog-no-cache"
  default_ttl = 0
  max_ttl     = 0
  min_ttl     = 0

  parameters_in_cache_key_and_forwarded_to_origin {
    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "none"
    }

    query_strings_config {
      query_string_behavior = "none"
    }

    enable_accept_encoding_brotli = false
    enable_accept_encoding_gzip   = false
  }
}

# Data, schedule and sitemap. How long a file is cached comes from its own Cache-Control header;
# default_ttl covers files without one.
resource "aws_cloudfront_cache_policy" "nba_data" {
  name        = "NBAData"
  default_ttl = 86400
  max_ttl     = 31536000
  min_ttl     = 1

  parameters_in_cache_key_and_forwarded_to_origin {
    cookies_config {
      cookie_behavior = "none"
    }

    headers_config {
      header_behavior = "whitelist"
      headers {
        items = ["Origin"]
      }
    }

    query_strings_config {
      query_string_behavior = "whitelist"
      query_strings {
        items = ["v"]
      }
    }

    enable_accept_encoding_brotli = true
    enable_accept_encoding_gzip   = true
  }
}

# Let CloudFront sign its requests to the two private buckets.
resource "aws_cloudfront_origin_access_control" "frontend" {
  name                              = "roryeagan.com-nba.s3.us-east-1.amazonaws.com"
  description                       = "OAC-for-nba-frontend"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_origin_access_control" "data" {
  name                              = "roryeagan.com-nba-processed-data.s3.us-east-1.amazonaws.com"
  description                       = "OAC-for-nba-data"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_function" "frontend_security_headers" {
  name    = "minutesmap-frontend-security-headers"
  runtime = "cloudfront-js-2.0"
  comment = "Add browser security headers to frontend responses"
  publish = true
  code    = <<EOF
function handler(event) {
  var response = event.response;
  var headers = response.headers;

  headers['content-security-policy'] = {
    value: "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' ${aws_apigatewayv2_api.websocket_api.api_endpoint}; worker-src 'none'; media-src 'none'; manifest-src 'self'; upgrade-insecure-requests"
  };
  headers['permissions-policy'] = {
    value: 'accelerometer=(), autoplay=(), camera=(), display-capture=(), encrypted-media=(), fullscreen=(self), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), picture-in-picture=(), publickey-credentials-get=(), usb=()'
  };
  headers['referrer-policy'] = { value: 'strict-origin-when-cross-origin' };
  headers['strict-transport-security'] = { value: 'max-age=63072000; includeSubDomains; preload' };
  headers['x-content-type-options'] = { value: 'nosniff' };
  headers['x-frame-options'] = { value: 'DENY' };

  return response;
}
EOF
}

resource "aws_cloudfront_distribution" "main" {
  enabled             = true
  is_ipv6_enabled     = true
  aliases             = ["minutesmap.com", "www.minutesmap.com"]
  price_class         = "PriceClass_All"
  default_root_object = "index.html"

  # ---------------------------------------------------------
  # ORIGINS
  # ---------------------------------------------------------

  # Origin 1: Frontend Bucket (The Website)
  origin {
    domain_name              = aws_s3_bucket.frontend_bucket.bucket_regional_domain_name
    origin_id                = aws_s3_bucket.frontend_bucket.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.frontend.id
  }

  # Origin 2: Data Bucket (The JSON stats)
  origin {
    domain_name              = aws_s3_bucket.data_bucket.bucket_regional_domain_name
    origin_id                = aws_s3_bucket.data_bucket.bucket_regional_domain_name
    origin_access_control_id = aws_cloudfront_origin_access_control.data.id
  }

  # Origin 2b: the Data Bucket's data/ folder, so /sitemap.xml serves data/sitemap.xml,
  # which the poller writes (search engines only accept a sitemap at the site root).
  origin {
    domain_name              = aws_s3_bucket.data_bucket.bucket_regional_domain_name
    origin_id                = "DataBucketDataFolder"
    origin_path              = "/data"
    origin_access_control_id = aws_cloudfront_origin_access_control.data.id
  }

  # Origin 3: PostHog ingestion
  origin {
    domain_name = "us.i.posthog.com"
    origin_id   = "PostHogOrigin"

    custom_origin_config {
      http_port              = 80
      https_port             = 443
      origin_protocol_policy = "https-only"
      origin_ssl_protocols   = ["TLSv1.2"]
    }
  }

  # ---------------------------------------------------------
  # BEHAVIORS
  # ---------------------------------------------------------

  # 1. SPECIAL RULE: Proxy PostHog ingestion
  ordered_cache_behavior {
    path_pattern     = "/ph/*"
    target_origin_id = "PostHogOrigin"

    cache_policy_id          = aws_cloudfront_cache_policy.posthog_no_cache.id
    origin_request_policy_id = "88a5eaf4-2fd4-4709-b370-b4c650ea3fcf"

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.posthog_rewrite.arn
    }

    compress               = true
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD", "OPTIONS", "PUT", "POST", "PATCH", "DELETE"]
    cached_methods         = ["GET", "HEAD"]
  }

  # 2. SPECIAL RULE: Serve JSON data from the Data Bucket
  ordered_cache_behavior {
    path_pattern     = "/data/*"
    target_origin_id = aws_s3_bucket.data_bucket.bucket_regional_domain_name

    # Modern Policy IDs
    cache_policy_id            = aws_cloudfront_cache_policy.nba_data.id
    origin_request_policy_id   = "88a5eaf4-2fd4-4709-b370-b4c650ea3fcf"
    response_headers_policy_id = "60669652-455b-4ae9-85a4-c4c02393f86c"

    compress               = true
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
  }

  # 3. SPECIAL RULE: Serve Schedule from the Data Bucket
  ordered_cache_behavior {
    path_pattern     = "/schedule/*"
    target_origin_id = aws_s3_bucket.data_bucket.bucket_regional_domain_name

    # Use exact same policies as /data/ for consistency
    cache_policy_id            = aws_cloudfront_cache_policy.nba_data.id
    origin_request_policy_id   = "88a5eaf4-2fd4-4709-b370-b4c650ea3fcf"
    response_headers_policy_id = "60669652-455b-4ae9-85a4-c4c02393f86c"

    compress               = true
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
  }

  # 4. SPECIAL RULE: Serve the sitemap the poller writes to the Data Bucket
  ordered_cache_behavior {
    path_pattern     = "/sitemap.xml"
    target_origin_id = "DataBucketDataFolder"

    cache_policy_id          = aws_cloudfront_cache_policy.nba_data.id
    origin_request_policy_id = "88a5eaf4-2fd4-4709-b370-b4c650ea3fcf"

    compress               = true
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
  }

  # 5. DEFAULT RULE: Serve the App from the Frontend Bucket
  default_cache_behavior {
    target_origin_id = aws_s3_bucket.frontend_bucket.bucket_regional_domain_name

    # Modern Policy IDs
    cache_policy_id          = "658327ea-f89d-4fab-a63d-7e88639e58f6"
    origin_request_policy_id = "88a5eaf4-2fd4-4709-b370-b4c650ea3fcf"

    function_association {
      event_type   = "viewer-request"
      function_arn = aws_cloudfront_function.spa_rewrite.arn
    }

    function_association {
      event_type   = "viewer-response"
      function_arn = aws_cloudfront_function.frontend_security_headers.arn
    }

    compress               = true
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
  }

  # ---------------------------------------------------------
  # SSL & RESTRICTIONS
  # ---------------------------------------------------------

  viewer_certificate {
    acm_certificate_arn      = data.aws_acm_certificate.site_cert.arn
    ssl_support_method       = "sni-only"
    minimum_protocol_version = "TLSv1.2_2021"
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }
}
