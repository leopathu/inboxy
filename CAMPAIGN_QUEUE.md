# Campaign Queue System

## Overview
The email campaign system uses Laravel's queue system to send emails in the background. This allows campaigns to be processed asynchronously without blocking the UI.

## Queue Architecture

### Jobs
1. **ProcessCampaign** - Main job that processes a campaign
   - Updates campaign status to 'sending'
   - Fetches all active subscribers from selected lists
   - Dispatches individual SendCampaignEmail jobs
   - Updates campaign status to 'sent' when complete
   - Queue: `campaigns`

2. **SendCampaignEmail** - Sends individual email to one subscriber
   - Checks if brand has SMTP settings configured
   - If brand has SMTP (host, username, password), uses brand's SMTP server
   - If brand SMTP is empty, falls back to application's default mailer (AWS SES)
   - Replaces personalization tokens ({first_name}, {last_name}, {email}, etc.)
   - Adds tracking pixel for open tracking
   - Replaces links with tracking URLs for click tracking
   - Increments campaign stats (total_sent)
   - Queue: `emails`

### Email Service Configuration
The system intelligently selects the email service:

1. **Brand SMTP Settings** (Priority 1)
   - If `smtp_host`, `smtp_username`, and `smtp_password` are configured in the brand
   - Uses the brand's dedicated SMTP server
   - Allows each brand to use their own email service

2. **Application Default** (Fallback)
   - If brand SMTP is not configured
   - Uses the application's default mail driver (typically AWS SES)
   - Configured in `.env` file under `MAIL_*` settings

### Real-time Updates
The system broadcasts campaign stats updates using Laravel Echo:
- Event: `CampaignStatsUpdated`
- Channel: `brand.{brand_id}` (private channel)
- Frontend automatically updates campaign stats in real-time

## Running the Queue Worker

### Development
Start the queue worker in development:
```bash
ddev artisan queue:work --queue=campaigns,emails,default --tries=3
```

### Production
Use supervisor to keep the queue worker running:

```ini
[program:inboxy-queue-worker]
process_name=%(program_name)s_%(process_num)02d
command=php /path/to/inboxy/artisan queue:work --queue=campaigns,emails,default --tries=3 --timeout=120
autostart=true
autorestart=true
stopasgroup=true
killasgroup=true
user=www-data
numprocs=4
redirect_stderr=true
stdout_logfile=/path/to/inboxy/storage/logs/worker.log
stopwaitsecs=3600
```

## Campaign Sending Flow

### Send Now
1. User clicks "Send Newsletter Now"
2. Campaign status set to 'draft' initially
3. ProcessCampaign job dispatched immediately
4. Job updates status to 'sending'
5. Individual SendCampaignEmail jobs dispatched for each subscriber
6. Campaign status updated to 'sent' when processing completes

### Schedule Campaign
1. User selects date/time and clicks "Schedule Campaign"
2. Campaign status set to 'scheduled'
3. ProcessCampaign job dispatched with delay
4. Job waits until scheduled time
5. Then follows same flow as "Send Now"

## Token Replacement

The following tokens are automatically replaced in email messages:
- `{first_name}` - Subscriber's first name from custom fields
- `{last_name}` - Subscriber's last name from custom fields
- `{email}` - Subscriber's email address
- `{current_day}` - Current day (DD)
- `{current_month}` - Current month name (e.g., February)
- `{current_year}` - Current year (YYYY)
- `{unsubscribe_link}` - Unsubscribe link with verification token

## Tracking

### Open Tracking
- A 1x1 transparent tracking pixel is appended to emails when `track_opens` is enabled
- When the email is opened, the pixel is loaded and tracked
- Route: `GET /campaigns/{campaign}/track/open/{subscriber}`

### Click Tracking
- All links in emails are replaced with tracking URLs when `track_clicks` is enabled
- When clicked, the click is tracked and user is redirected to original URL
- Route: `GET /campaigns/{campaign}/track/click/{subscriber}?url={base64_encoded_url}`

## Database Tables

### campaigns
Stores campaign configuration and stats:
- status: draft|scheduled|sending|sent|paused|cancelled
- total_sent: Number of emails sent
- total_opens: Number of times emails were opened
- total_clicks: Number of times links were clicked
- sent_at: Timestamp when campaign finished sending

### jobs
Laravel's job queue table (auto-created):
- Stores pending jobs
- Cleared automatically when jobs complete

## Monitoring

### Check Queue Status
```bash
# View queued jobs
ddev artisan queue:monitor

# View failed jobs
ddev artisan queue:failed

# Retry failed jobs
ddev artisan queue:retry all
```

### Logs
- Queue worker logs: `storage/logs/laravel.log`
- Campaign processing: Search for "Processing campaign" in logs
- Individual emails: Search for "Campaign email sent" in logs

## Broadcasting Setup (Optional)

For real-time updates, configure Laravel Echo:

1. Install Laravel Echo and Pusher (or use Laravel WebSockets):
```bash
npm install --save-dev laravel-echo pusher-js
```

2. Update `resources/js/bootstrap.js`:
```javascript
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';

window.Pusher = Pusher;

window.Echo = new Echo({
    broadcaster: 'pusher',
    key: import.meta.env.VITE_PUSHER_APP_KEY,
    cluster: import.meta.env.VITE_PUSHER_APP_CLUSTER,
    forceTLS: true
});
```

3. Update `.env`:
```
BROADCAST_DRIVER=pusher
PUSHER_APP_ID=your-app-id
PUSHER_APP_KEY=your-app-key
PUSHER_APP_SECRET=your-app-secret
PUSHER_APP_CLUSTER=your-cluster
```

Without broadcasting, campaigns will still work but stats won't update in real-time.
