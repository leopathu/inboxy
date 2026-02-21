<?php

namespace App\Jobs;

use App\Models\Campaign;
use App\Models\Subscriber;
use App\Events\CampaignStatsUpdated;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class ProcessCampaign implements ShouldQueue
{
    use Queueable;

    public $tries = 1;
    public $timeout = 3600;

    /**
     * Create a new job instance.
     */
    public function __construct(
        public Campaign $campaign
    ) {
        //
    }

    /**
     * Execute the job.
     */
    public function handle(): void
    {
        try {
            // Load brand relationship
            $this->campaign->load('brand');
            
            // Update campaign status to sending
            $this->campaign->update(['status' => 'sending']);
            broadcast(new CampaignStatsUpdated($this->campaign->fresh()));

            // Get all active subscribers from selected lists
            $subscribers = Subscriber::whereIn('list_id', $this->campaign->recipient_lists)
                ->where('status', 'active')
                ->select('id', 'email', 'custom_fields', 'list_id')
                ->distinct('email')
                ->get();

            Log::info("Processing campaign", [
                'campaign_id' => $this->campaign->id,
                'total_subscribers' => $subscribers->count()
            ]);

            // Dispatch individual email jobs
            foreach ($subscribers as $subscriber) {
                SendCampaignEmail::dispatch($this->campaign, $subscriber)
                    ->onQueue('emails');
            }

            // Update campaign status to sent and set sent_at timestamp
            $this->campaign->update([
                'status' => 'sent',
                'sent_at' => now()
            ]);

            broadcast(new CampaignStatsUpdated($this->campaign->fresh()));

            Log::info("Campaign processing completed", [
                'campaign_id' => $this->campaign->id
            ]);

        } catch (\Exception $e) {
            $this->campaign->update(['status' => 'draft']);
            broadcast(new CampaignStatsUpdated($this->campaign->fresh()));
            
            Log::error("Failed to process campaign", [
                'campaign_id' => $this->campaign->id,
                'error' => $e->getMessage()
            ]);
            
            throw $e;
        }
    }
}
