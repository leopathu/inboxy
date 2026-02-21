<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Unsubscribed Successfully</title>
    <style>
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Oxygen, Ubuntu, Cantarell, sans-serif;
            background-color: #f3f4f6;
            display: flex;
            align-items: center;
            justify-content: center;
            min-height: 100vh;
            margin: 0;
            padding: 20px;
        }
        .container {
            background: white;
            border-radius: 8px;
            box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
            max-width: 500px;
            padding: 40px;
            text-align: center;
        }
        .icon {
            color: #10b981;
            font-size: 48px;
            margin-bottom: 20px;
        }
        h1 {
            color: #111827;
            font-size: 24px;
            font-weight: 600;
            margin: 0 0 10px;
        }
        p {
            color: #6b7280;
            font-size: 16px;
            line-height: 1.5;
            margin: 0;
        }
        .email {
            background: #f3f4f6;
            border-radius: 4px;
            color: #374151;
            display: inline-block;
            font-family: monospace;
            font-size: 14px;
            margin: 20px 0;
            padding: 8px 12px;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="icon">✓</div>
        <h1>Successfully Unsubscribed</h1>
        <p>The email address</p>
        <div class="email">{{ $email }}</div>
        <p>has been removed from our mailing list.</p>
        <p style="margin-top: 20px;">You will no longer receive emails from us.</p>
    </div>
</body>
</html>
