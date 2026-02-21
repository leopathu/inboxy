<?php

namespace App\Jobs;

use App\Models\Campaign;
use App\Models\Subscriber;
use App\Events\CampaignStatsUpdated;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Log;

class SendCampaignEmail implements ShouldQueue
{
    use Queueable;

    public $tries = 3;
    public $timeout = 120;

    /**
     * Create a new job instance.
     */
    public function __construct(
        public Campaign $campaign,
        public Subscriber $subscriber
    ) {
        //
    }

    /**
     * Execute the job.
     */
    public function handle(): void
    {
        try {
            // Get the brand to check for SMTP settings
            $brand = $this->campaign->brand;
            
            // Configure mail transport based on brand settings
            $this->configureMailTransport($brand);
            
            // Replace tokens in the message
            $message = $this->replaceTokens($this->campaign->message, $this->subscriber);
            $subject = $this->replaceTokens($this->campaign->subject_line, $this->subscriber);

            // Add tracking pixel for open tracking
            if ($this->campaign->track_opens) {
                $trackingPixel = '<img src="' . route('campaigns.track.open', [
                    'campaign' => $this->campaign->id,
                    'subscriber' => $this->subscriber->id
                ]) . '" width="1" height="1" style="display:none;" />';
                $message .= $trackingPixel;
            }

            // Replace links with tracking URLs for click tracking
            if ($this->campaign->track_clicks) {
                $message = $this->replaceLinksWithTracking($message);
            }

            // Send the email
            Mail::send([], [], function ($mail) use ($subject, $message) {
                $mail->to($this->subscriber->email)
                    ->from($this->campaign->from_email, $this->campaign->from_name)
                    ->replyTo($this->campaign->reply_to_email ?: $this->campaign->from_email)
                    ->subject($subject)
                    ->html($message);
            });

            // Update campaign stats
            $this->campaign->increment('total_sent');

            // Broadcast stats update
            broadcast(new CampaignStatsUpdated($this->campaign->fresh()));

            Log::info("Campaign email sent", [
                'campaign_id' => $this->campaign->id,
                'subscriber_id' => $this->subscriber->id,
                'email' => $this->subscriber->email
            ]);

        } catch (\Exception $e) {
            Log::error("Failed to send campaign email", [
                'campaign_id' => $this->campaign->id,
                'subscriber_id' => $this->subscriber->id,
                'error' => $e->getMessage()
            ]);
            throw $e;
        }
    }

    /**
     * Configure mail transport based on brand SMTP settings or application default
     */
    private function configureMailTransport($brand): void
    {
        // Check if brand has SMTP settings configured
        if ($brand->smtp_host && $brand->smtp_username && $brand->smtp_password) {
            // Use brand's SMTP settings
            $transport = new \Symfony\Component\Mailer\Transport\Smtp\EsmtpTransport(
                $brand->smtp_host,
                $brand->smtp_port ?? 587,
                $brand->smtp_encryption === 'ssl'
            );
            
            $transport->setUsername($brand->smtp_username);
            $transport->setPassword($brand->smtp_password);
            
            // Create mailer with custom transport
            $mailer = new \Symfony\Component\Mailer\Mailer($transport);
            
            // Set the mailer on Mail facade
            Mail::setSymfonyTransport($transport);
            
            Log::info("Using brand SMTP settings", [
                'brand_id' => $brand->id,
                'smtp_host' => $brand->smtp_host
            ]);
        } else {
            // Use application default (SES or configured mailer)
            Log::info("Using application default mail settings", [
                'brand_id' => $brand->id,
                'mailer' => config('mail.default')
            ]);
        }
    }

    /**
     * Replace tokens in the content with subscriber data
     */
    private function replaceTokens(string $content, Subscriber $subscriber): string
    {
        $customFields = $subscriber->custom_fields ?? [];
        
        $replacements = [
            '{first_name}' => $customFields['first_name'] ?? '',
            '{last_name}' => $customFields['last_name'] ?? '',
            '{email}' => $subscriber->email,
            '{current_day}' => now()->format('d'),
            '{current_month}' => now()->format('F'),
            '{current_year}' => now()->format('Y'),
            '{unsubscribe_link}' => route('subscribers.unsubscribe', [
                'subscriber' => $subscriber->id,
                'campaign' => $this->campaign->id,
                'token' => md5($subscriber->email . config('app.key'))
            ])
        ];

        return str_replace(array_keys($replacements), array_values($replacements), $content);
    }

    /**
     * Replace links with tracking URLs
     */
    private function replaceLinksWithTracking(string $content): string
    {
        return preg_replace_callback(
            '/<a\s+(?:[^>]*?\s+)?href=(["\'])(.*?)\1/i',
            function ($matches) {
                $url = $matches[2];
                if (str_starts_with($url, 'http')) {
                    $trackingUrl = route('campaigns.track.click', [
                        'campaign' => $this->campaign->id,
                        'subscriber' => $this->subscriber->id,
                        'url' => base64_encode($url)
                    ]);
                    return '<a href="' . $trackingUrl . '"';
                }
                return $matches[0];
            },
            $content
        );
    }
}
