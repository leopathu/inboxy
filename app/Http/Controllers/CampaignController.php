<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\Campaign;
use App\Models\EmailList;
use App\Models\Subscriber;
use App\Models\CampaignOpen;
use App\Models\CampaignClick;
use App\Models\CampaignUnsubscribe;
use App\Models\CampaignBounce;
use App\Models\CampaignSpamReport;
use App\Jobs\ProcessCampaign;
use Illuminate\Http\Request;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

class CampaignController extends Controller
{
    /**
     * Display a listing of campaigns.
     */
    public function index(Brand $brand): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        $campaigns = Campaign::where('brand_id', $brand->id)
            ->orderBy('created_at', 'desc')
            ->get();

        return Inertia::render('Campaigns/Index', [
            'campaigns' => $campaigns,
            'brand' => $brand->only('id', 'name', 'brand_logo', 'from_name', 'from_email'),
        ]);
    }

    /**
     * Show the form for creating a new campaign.
     */
    public function create(Brand $brand): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        $lists = EmailList::where('brand_id', $brand->id)->get();

        return Inertia::render('Campaigns/Create', [
            'brand' => $brand->only('id', 'name', 'brand_logo', 'from_name', 'from_email', 'default_url_query_string', 'track_opens', 'track_clicks'),
            'lists' => $lists,
        ]);
    }

    /**
     * Store a newly created campaign in storage.
     */
    public function store(Request $request, Brand $brand): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        $validated = $request->validate([
            'subject_line' => 'required|string|max:255',
            'from_name' => 'required|string|max:255',
            'from_email' => 'required|email|max:255',
            'reply_to_email' => 'nullable|email|max:255',
            'query_string' => 'nullable|string|max:255',
            'attachments' => 'nullable|array',
            'track_opens' => 'boolean',
            'track_clicks' => 'boolean',
            'save_as_template' => 'boolean',
            'message' => 'required|string',
            'recipient_lists' => 'required|array',
            'recipient_lists.*' => 'exists:lists,id',
            'status' => 'required|in:draft,scheduled,sent',
            'scheduled_at' => 'nullable|date|after:now',
        ]);

        // Calculate total recipients
        $totalRecipients = \App\Models\Subscriber::whereIn('list_id', $validated['recipient_lists'])
            ->where('status', 'active')
            ->distinct('email')
            ->count();

        $campaign = Campaign::create([
            ...$validated,
            'brand_id' => $brand->id,
            'total_recipients' => $totalRecipients,
        ]);

        // Dispatch campaign processing job if status is 'sent' (send now)
        if ($validated['status'] === 'sent') {
            ProcessCampaign::dispatch($campaign)->onQueue('campaigns');
        }

        // Schedule campaign if status is 'scheduled'
        if ($validated['status'] === 'scheduled' && $validated['scheduled_at']) {
            $scheduledAt = \Carbon\Carbon::parse($validated['scheduled_at']);
            ProcessCampaign::dispatch($campaign)
                ->onQueue('campaigns')
                ->delay($scheduledAt);
        }

        return redirect()->route('brands.campaigns.index', $brand->id)
            ->with('success', 'Campaign created successfully.');
    }

    /**
     * Show the form for editing the specified campaign.
     */
    public function edit(Brand $brand, Campaign $campaign): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($campaign->brand_id !== $brand->id) {
            abort(404);
        }

        $lists = EmailList::where('brand_id', $brand->id)->get();

        return Inertia::render('Campaigns/Edit', [
            'campaign' => $campaign,
            'brand' => $brand->only('id', 'name', 'brand_logo', 'from_name', 'from_email', 'default_url_query_string', 'track_opens', 'track_clicks'),
            'lists' => $lists,
        ]);
    }

    /**
     * Update the specified campaign in storage.
     */
    public function update(Request $request, Brand $brand, Campaign $campaign): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($campaign->brand_id !== $brand->id) {
            abort(404);
        }

        $validated = $request->validate([
            'subject_line' => 'required|string|max:255',
            'from_name' => 'required|string|max:255',
            'from_email' => 'required|email|max:255',
            'reply_to_email' => 'nullable|email|max:255',
            'query_string' => 'nullable|string|max:255',
            'attachments' => 'nullable|array',
            'track_opens' => 'boolean',
            'track_clicks' => 'boolean',
            'save_as_template' => 'boolean',
            'message' => 'required|string',
            'recipient_lists' => 'required|array',
            'recipient_lists.*' => 'exists:lists,id',
            'status' => 'required|in:draft,scheduled,sent',
            'scheduled_at' => 'nullable|date|after:now',
        ]);

        // Calculate total recipients
        $totalRecipients = \App\Models\Subscriber::whereIn('list_id', $validated['recipient_lists'])
            ->where('status', 'active')
            ->distinct('email')
            ->count();

        $campaign->update([
            ...$validated,
            'total_recipients' => $totalRecipients,
        ]);

        // Dispatch campaign processing job if status changed to 'sent'
        if ($validated['status'] === 'sent' && $campaign->wasChanged('status')) {
            ProcessCampaign::dispatch($campaign)->onQueue('campaigns');
        }

        // Schedule campaign if status is 'scheduled'
        if ($validated['status'] === 'scheduled' && $validated['scheduled_at']) {
            $scheduledAt = \Carbon\Carbon::parse($validated['scheduled_at']);
            ProcessCampaign::dispatch($campaign)
                ->onQueue('campaigns')
                ->delay($scheduledAt);
        }

        return redirect()->route('brands.campaigns.index', $brand->id)
            ->with('success', 'Campaign updated successfully.');
    }

    /**
     * Remove the specified campaign from storage.
     */
    public function destroy(Brand $brand, Campaign $campaign): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($campaign->brand_id !== $brand->id) {
            abort(404);
        }

        $campaign->delete();

        return back()->with('success', 'Campaign deleted successfully.');
    }

    /**
     * Send test email.
     */
    public function sendTest(Request $request, Brand $brand, Campaign $campaign)
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($campaign->brand_id !== $brand->id) {
            abort(404);
        }

        $validated = $request->validate([
            'test_emails' => 'required|string',
        ]);

        $emails = array_map('trim', explode(',', $validated['test_emails']));

        // Filter out suppressed emails
        $filtered = \App\Services\EmailService::filterEmails($emails);

        if (count($filtered['blocked']) > 0) {
            $blockedList = collect($filtered['blocked'])->pluck('email')->implode(', ');
            return response()->json([
                'success' => false,
                'message' => 'Some emails are suppressed and cannot receive emails: ' . $blockedList,
                'blocked' => $filtered['blocked'],
            ], 422);
        }

        // TODO: Implement actual email sending logic
        // For now, just return success with filtered emails

        return response()->json([
            'success' => true,
            'message' => 'Test emails sent to: ' . implode(', ', $filtered['allowed']),
            'sent_to' => $filtered['allowed'],
        ]);
    }

    /**
     * Track email open.
     */
    public function trackOpen(Campaign $campaign, $subscriberId)
    {
        $subscriber = Subscriber::find($subscriberId);
        
        if ($subscriber && $campaign->track_opens) {
            // Get IP and user agent
            $ipAddress = request()->ip();
            $userAgent = request()->userAgent();
            
            // Get country from IP (you can use a GeoIP service here)
            $country = $this->getCountryFromIp($ipAddress);
            
            // Create open record
            CampaignOpen::create([
                'campaign_id' => $campaign->id,
                'subscriber_id' => $subscriber->id,
                'ip_address' => $ipAddress,
                'user_agent' => $userAgent,
                'country' => $country,
            ]);
            
            $campaign->increment('total_opens');
            
            // Broadcast stats update
            broadcast(new \App\Events\CampaignStatsUpdated($campaign->fresh()));
        }

        // Return 1x1 transparent pixel
        return response(base64_decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'))
            ->header('Content-Type', 'image/gif')
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            ->header('Pragma', 'no-cache');
    }

    /**
     * Track link click and redirect.
     */
    public function trackClick(Request $request, Campaign $campaign, $subscriberId)
    {
        $subscriber = Subscriber::find($subscriberId);
        $url = base64_decode($request->query('url'));
        
        if ($subscriber && $campaign->track_clicks) {
            // Get IP and user agent
            $ipAddress = request()->ip();
            $userAgent = request()->userAgent();
            
            // Get country from IP
            $country = $this->getCountryFromIp($ipAddress);
            
            // Create click record
            CampaignClick::create([
                'campaign_id' => $campaign->id,
                'subscriber_id' => $subscriber->id,
                'url' => $url,
                'ip_address' => $ipAddress,
                'user_agent' => $userAgent,
                'country' => $country,
            ]);
            
            $campaign->increment('total_clicks');
            
            // Broadcast stats update
            broadcast(new \App\Events\CampaignStatsUpdated($campaign->fresh()));
        }
        
        return redirect($url);
    }

    /**
     * Show campaign reports.
     */
    public function reports(Brand $brand, Campaign $campaign): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($campaign->brand_id !== $brand->id) {
            abort(404);
        }

        // Calculate statistics
        $totalSent = $campaign->total_sent;
        $totalOpened = $campaign->opens()->distinct('subscriber_id')->count();
        $totalNotOpened = $totalSent - $totalOpened;
        $totalClicked = $campaign->clicks()->distinct('subscriber_id')->count();
        $totalUnsubscribed = $campaign->unsubscribes()->count();
        $totalBounced = $campaign->bounces()->count();
        $totalSpam = $campaign->spamReports()->count();

        // Top 10 countries for opens
        $topCountries = $campaign->opens()
            ->select('country', DB::raw('count(*) as opens'))
            ->whereNotNull('country')
            ->groupBy('country')
            ->orderByDesc('opens')
            ->limit(10)
            ->get();

        // Link activity
        $linkActivity = $campaign->clicks()
            ->select('url', DB::raw('count(*) as total_clicks'), DB::raw('count(distinct subscriber_id) as unique_clicks'))
            ->groupBy('url')
            ->orderByDesc('total_clicks')
            ->get();

        // Last 10 opens
        $lastOpens = $campaign->opens()
            ->with('subscriber')
            ->orderByDesc('created_at')
            ->limit(10)
            ->get();

        // Last 10 unsubscribes
        $lastUnsubscribes = $campaign->unsubscribes()
            ->with('subscriber')
            ->orderByDesc('created_at')
            ->limit(10)
            ->get();

        // Last 10 bounces
        $lastBounces = $campaign->bounces()
            ->with('subscriber')
            ->orderByDesc('created_at')
            ->limit(10)
            ->get();

        // Last 10 spam reports
        $lastSpam = $campaign->spamReports()
            ->with('subscriber')
            ->orderByDesc('created_at')
            ->limit(10)
            ->get();

        // All countries with opens
        $allCountries = $campaign->opens()
            ->select('country', DB::raw('count(*) as opens'))
            ->whereNotNull('country')
            ->groupBy('country')
            ->orderByDesc('opens')
            ->get();

        return Inertia::render('Campaigns/Reports', [
            'brand' => $brand->only('id', 'name', 'brand_logo'),
            'campaign' => $campaign,
            'statistics' => [
                'sent' => $totalSent,
                'opened' => $totalOpened,
                'not_opened' => $totalNotOpened,
                'clicked' => $totalClicked,
                'unsubscribed' => $totalUnsubscribed,
                'bounced' => $totalBounced,
                'spam' => $totalSpam,
            ],
            'topCountries' => $topCountries,
            'linkActivity' => $linkActivity,
            'lastOpens' => $lastOpens,
            'lastUnsubscribes' => $lastUnsubscribes,
            'lastBounces' => $lastBounces,
            'lastSpam' => $lastSpam,
            'allCountries' => $allCountries,
        ]);
    }

    /**
     * Handle bounce notification (webhook endpoint)
     */
    public function handleBounce(Request $request, Campaign $campaign)
    {
        $validated = $request->validate([
            'subscriber_id' => 'required|exists:subscribers,id',
            'email' => 'required|email',
            'bounce_type' => 'nullable|string',
            'reason' => 'nullable|string',
        ]);

        $subscriber = \App\Models\Subscriber::find($validated['subscriber_id']);

        // Record the bounce
        CampaignBounce::create([
            'campaign_id' => $campaign->id,
            'subscriber_id' => $validated['subscriber_id'],
            'email' => $validated['email'],
            'bounce_type' => $validated['bounce_type'] ?? 'hard',
            'reason' => $validated['reason'] ?? 'Unknown bounce',
            'bounced_at' => now(),
        ]);

        // Update campaign bounce counter
        $campaign->increment('total_bounces');

        // Automatically add to suppression list
        \App\Models\SuppressionList::suppressEmail(
            $validated['email'],
            'bounce',
            null,
            "Auto-suppressed from campaign: {$campaign->name}. Reason: " . ($validated['reason'] ?? 'Bounced')
        );

        return response()->json(['success' => true, 'message' => 'Bounce recorded and email suppressed']);
    }

    /**
     * Get country from IP address.
     */
    private function getCountryFromIp($ip)
    {
        // For now, return null. You can integrate with a GeoIP service like:
        // - geoip2/geoip2 (MaxMind)
        // - stevebauman/location
        // - torann/geoip
        return null;
    }
}
