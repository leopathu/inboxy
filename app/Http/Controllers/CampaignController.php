<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\Campaign;
use App\Models\EmailList;
use App\Jobs\ProcessCampaign;
use Illuminate\Http\Request;
use Illuminate\Http\RedirectResponse;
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

        // TODO: Implement actual email sending logic
        // For now, just return success

        return response()->json([
            'success' => true,
            'message' => 'Test emails sent to: ' . implode(', ', $emails),
        ]);
    }

    /**
     * Track email open.
     */
    public function trackOpen(Campaign $campaign, $subscriber)
    {
        $campaign->increment('total_opens');
        
        // Broadcast stats update
        broadcast(new \App\Events\CampaignStatsUpdated($campaign->fresh()));

        // Return 1x1 transparent pixel
        return response(base64_decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'))
            ->header('Content-Type', 'image/gif')
            ->header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
            ->header('Pragma', 'no-cache');
    }

    /**
     * Track link click and redirect.
     */
    public function trackClick(Request $request, Campaign $campaign, $subscriber)
    {
        $campaign->increment('total_clicks');
        
        // Broadcast stats update
        broadcast(new \App\Events\CampaignStatsUpdated($campaign->fresh()));

        $url = base64_decode($request->query('url'));
        
        return redirect($url);
    }
}
