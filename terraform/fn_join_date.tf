# --- Function 1: ws-joinDate-handler ---

# --- 1. IAM Permissions for ws-joinDate-handler ---

# A. The Trust Policy
data "aws_iam_policy_document" "ws_join_date_trust" {
  statement {
    effect = "Allow"
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
    actions = ["sts:AssumeRole"]
  }
}

# B. The Role Itself
resource "aws_iam_role" "ws_join_date_role" {
  name               = "ws-joinDate-handler-role"
  assume_role_policy = data.aws_iam_policy_document.ws_join_date_trust.json

  permissions_boundary = var.iam_boundary_arn
}

# C. Basic Logging
resource "aws_iam_role_policy_attachment" "ws_join_date_logs" {
  role       = aws_iam_role.ws_join_date_role.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# D. DynamoDB Permissions (Write Connection)
resource "aws_iam_role_policy" "ws_join_date_dynamo" {
  name = "data_access"
  role = aws_iam_role.ws_join_date_role.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        # Permission to register the user in DateConnections
        Effect = "Allow"
        Action = [
          "dynamodb:PutItem"
        ]
        Resource = aws_dynamodb_table.date_connections.arn
      }
    ]
  })
}

# --- 2. The Lambda Function ---

data "archive_file" "zip_ws_join_date" {
  type             = "zip"
  source_dir       = local.src_ws_join_date
  output_file_mode = "0644"
  excludes         = ["__pycache__"]
  output_path      = "${local.build_dir}/ws-joinDate-handler.zip"
}

resource "aws_lambda_function" "ws_join_date" {
  function_name = "ws-joinDate-handler"

  role = aws_iam_role.ws_join_date_role.arn

  handler = "lambda_function.handler"
  runtime = "python3.11"
  publish = false

  filename         = data.archive_file.zip_ws_join_date.output_path
  source_code_hash = data.archive_file.zip_ws_join_date.output_base64sha256

  environment {
    variables = {
      DATE_CONN_TABLE = aws_dynamodb_table.date_connections.name
    }
  }
}
