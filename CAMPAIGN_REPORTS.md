# Campaign Reports Documentation

## Overview
The campaign reports feature provides comprehensive analytics and tracking for email campaigns, including detailed statistics, geographic data, link activity, and subscriber interactions.

## Database Schema

### Tracking Tables

#### campaign_opens
- `id` - Primary key
- `campaign_id` - Foreign key to campaigns
- `subscriber_id` - Foreign key to subscribers
- `ip_address` - IP address of the opener
- `user_agent` - Browser/client user agent
- `country` - Geographic location (optional, requires GeoIP integration)
- `city` - City location (optional)
- `created_at` - Timestamp of the open event

#### campaign_clicks
- `id` - Primary key
- `campaign_id` - Foreign key to campaigns
- `subscriber_id` - Foreign key to subscribers
- `url` - The URL that was clicked
- `ip_address` - IP address of the clicker
- `user_agent` - Browser/client user agent
- `country` - Geographic location (optional)
- `city` - City location (optional)
- `created_at` - Timestamp of the click event

#### campaign_unsubscribes
- `id` - Primary key
- `campaign_id` - Foreign key to campaigns
- `subscriber_id` - Foreign key to subscribers
- `ip_address` - IP address of the unsubscriber
- `created_at` - Timestamp of the unsubscribe event

#### campaign_bounces
- `id` - Primary key
- `campaign_id` - Foreign key to campaigns
- `subscriber_id` - Foreign key to subscribers
- `type` - Bounce type (hard/soft)
- `reason` - Bounce reason/error message
- `created_at` - Timestamp of the bounce event

#### campaign_spam_reports
- `id` - Primary key
- `campaign_id` - Foreign key to campaigns
- `subscriber_id` - Foreign key to subscribers
- `ip_address` - IP address of the reporter
- `created_at` - Timestamp of the spam report

### Campaign Fields
Additional fields added to the `campaigns` table:
- `total_unsubscribes` - Counter for unsubscribes
- `total_bounces` - Counter for bounces
- `total_spam_reports` - Counter for spam reports

## Features

### 1. Statistics Boxes
Six key metrics displayed at the top of the report:
- **Opened**: Number of unique subscribers who opened the email (with percentage)
- **Not Opened**: Number of subscribers who haven't opened (with percentage)
- **Clicked**: Number of unique subscribers who clicked any link (with percentage)
- **Unsubscribed**: Number of subscribers who unsubscribed (with percentage)
- **Bounced**: Number of bounced emails (with percentage)
- **Marked as Spam**: Number of spam reports (with percentage)

### 2. Top 10 Countries - Pie Chart
- Visual representation of geographic distribution of email opens
- Shows top 10 countries by open count
- Interactive chart using Chart.js
- Color-coded for easy identification

### 3. Campaign Performance - Bar Chart
- Horizontal comparison of key metrics
- Bars for: Sent, Opened, Not Opened, Clicked, Unsubscribed, Bounced
- Color-coded for visual clarity
- Helps identify campaign effectiveness at a glance

### 4. Link Activity Table
- Lists all URLs clicked in the campaign
- Shows total clicks and unique clicks for each URL
- Truncates long URLs for better display
- Links are clickable to verify destination

### 5. Last 10 Opens Table
- Recent open events with subscriber details
- Shows email, name, country, and timestamp
- Helps identify recent engagement

### 6. Last 10 Unsubscribed Table
- Recent unsubscribe events
- Shows email, name, and timestamp
- Monitor unsubscribe patterns

### 7. Last 10 Bounced Table
- Recent bounce events with details
- Shows email, name, bounce type (hard/soft), reason, and timestamp
- Color-coded badges for bounce type
- Helps identify email deliverability issues

### 8. Last 10 Spam Reports Table
- Recent spam report events
- Shows email, name, and timestamp
- Monitor spam complaints

### 9. All Countries Table
- Complete list of all countries with opens
- Shows country name and total opens
- Export functionality to CSV
- Useful for geographic campaign analysis

## Routes

### Authenticated Routes
- `GET /brands/{brand}/campaigns/{campaign}/reports` - View campaign report

### Public Tracking Routes
- `GET /campaigns/{campaign}/track/open/{subscriber}` - Track email opens (returns 1x1 pixel)
- `GET /campaigns/{campaign}/track/click/{subscriber}?url={encoded_url}` - Track link clicks
- `GET /subscribers/{subscriber}/unsubscribe/{campaign}/{token}` - Handle unsubscribe requests

## Tracking Implementation

### Open Tracking
When an email is sent, a tracking pixel is embedded in the HTML:
```html
<img src="https://yourapp.com/campaigns/{campaign_id}/track/open/{subscriber_id}" width="1" height="1" />
```

When the subscriber opens the email:
1. Browser requests the tracking pixel
2. Server creates a `CampaignOpen` record with IP, user agent, country
3. Campaign `total_opens` counter is incremented
4. Real-time stats are broadcast via WebSocket
5. Returns a transparent 1x1 GIF image

### Click Tracking
All links in the email content are replaced with tracking URLs:
```
Original: https://example.com/product
Tracked: https://yourapp.com/campaigns/{campaign_id}/track/click/{subscriber_id}?url={base64_encoded_url}
```

When a subscriber clicks a link:
1. Request is received by tracking controller
2. Creates a `CampaignClick` record with URL, IP, user agent, country
3. Campaign `total_clicks` counter is incremented
4. Real-time stats are broadcast
5. User is redirected to the original URL

### Unsubscribe Tracking
Unsubscribe links are generated with a security token:
```
https://yourapp.com/subscribers/{subscriber_id}/unsubscribe/{campaign_id}/{token}
```

When a subscriber unsubscribes:
1. Token is verified for security
2. Creates a `CampaignUnsubscribe` record
3. Campaign `total_unsubscribes` counter is incremented
4. Subscriber status is updated to 'unsubscribed'
5. Real-time stats are broadcast
6. Shows unsubscribe confirmation page

## GeoIP Integration (Optional)

The tracking system supports geographic data collection. To enable:

### Option 1: MaxMind GeoIP2 (Recommended)
```bash
composer require geoip2/geoip2:~2.0
```

Download the GeoLite2 database and update the tracking methods:
```php
private function getCountryFromIp($ip)
{
    try {
        $reader = new \GeoIp2\Database\Reader('/path/to/GeoLite2-City.mmdb');
        $record = $reader->city($ip);
        return $record->country->name;
    } catch (\Exception $e) {
        return null;
    }
}
```

### Option 2: Stevebauman/Location
```bash
composer require stevebauman/location
```

Update tracking methods:
```php
private function getCountryFromIp($ip)
{
    $location = \Location::get($ip);
    return $location ? $location->countryName : null;
}
```

## Real-time Updates

Campaign statistics are broadcast in real-time using Laravel Broadcasting:

```php
// Event fired after each tracking action
broadcast(new CampaignStatsUpdated($campaign));
```

The campaign index page listens for updates:
```javascript
Echo.private(`brand.${brand.id}`)
    .listen('.campaign.stats.updated', (e) => {
        // Update local campaign stats
    });
```

## Charts and Visualizations

The reports page uses Chart.js for data visualization:

### Pie Chart Configuration
- Displays top 10 countries by opens
- 10 distinct colors for easy identification
- Legend positioned on the right
- Responsive and interactive

### Bar Chart Configuration
- Shows campaign performance metrics
- Color-coded bars for each metric
- Y-axis starts at zero for accurate comparison
- No legend (labels are self-explanatory)

## CSV Export

The "All Countries" table includes export functionality:
```javascript
const exportCountries = () => {
    // Creates CSV with country and opens data
    // Downloads as: campaign-{id}-countries.csv
};
```

## Running Migrations

To set up the tracking tables:
```bash
php artisan migrate
```

This will create:
- `campaign_opens`
- `campaign_clicks`
- `campaign_unsubscribes`
- `campaign_bounces`
- `campaign_spam_reports`

And add tracking fields to `campaigns` table.

## Models and Relationships

### Campaign Model
```php
$campaign->opens()          // HasMany CampaignOpen
$campaign->clicks()         // HasMany CampaignClick
$campaign->unsubscribes()   // HasMany CampaignUnsubscribe
$campaign->bounces()        // HasMany CampaignBounce
$campaign->spamReports()    // HasMany CampaignSpamReport
```

### Tracking Models
All tracking models include:
- Relationship to Campaign
- Relationship to Subscriber
- Fillable properties for mass assignment

## Performance Considerations

1. **Indexes**: All tracking tables have indexes on `campaign_id` and `subscriber_id` for fast queries
2. **Eager Loading**: Reports page uses eager loading for subscriber relationships
3. **Distinct Counts**: Unique opens/clicks use `distinct('subscriber_id')` for accuracy
4. **Pagination**: Consider adding pagination for "Last 10" tables if campaigns are very large
5. **Chart Data**: Limited to top 10 countries to keep charts readable

## Future Enhancements

Potential additions:
- Device type tracking (mobile vs desktop)
- Email client detection
- Heatmap for link clicks
- Time-based analytics (best time to send)
- A/B testing support
- Comparison between campaigns
- Export all data to Excel
- Scheduled reports via email
- Custom date range filtering
- Engagement scoring
