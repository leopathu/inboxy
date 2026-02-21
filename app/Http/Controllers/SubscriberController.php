<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\EmailList;
use App\Models\Subscriber;
use App\Models\Campaign;
use App\Models\CampaignUnsubscribe;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class SubscriberController extends Controller
{
    /**
     * Display a listing of subscribers for a list.
     */
    public function index(Brand $brand, EmailList $list): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id) {
            abort(404);
        }

        $subscribers = $list->subscribers()->latest()->get()->map(function ($subscriber) {
            return [
                'id' => $subscriber->id,
                'email' => $subscriber->email,
                'first_name' => $subscriber->first_name,
                'last_name' => $subscriber->last_name,
                'status' => $subscriber->status,
                'custom_fields' => $subscriber->custom_fields,
                'subscribed_at' => $subscriber->subscribed_at?->format('M d, Y'),
            ];
        });

        $customFields = $list->customFields;

        return Inertia::render('Subscribers/Index', [
            'subscribers' => $subscribers,
            'customFields' => $customFields,
            'list' => $list->only('id', 'name'),
            'brand' => $brand->only('id', 'name', 'brand_logo', 'from_name', 'from_email'),
        ]);
    }

    /**
     * Show the form for creating a new subscriber.
     */
    public function create(Brand $brand, EmailList $list): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id) {
            abort(404);
        }

        $customFields = $list->customFields;

        return Inertia::render('Subscribers/Create', [
            'customFields' => $customFields,
            'list' => $list->only('id', 'name'),
            'brand' => $brand->only('id', 'name', 'brand_logo', 'from_name', 'from_email'),
        ]);
    }

    /**
     * Store a newly created subscriber.
     */
    public function store(Request $request, Brand $brand, EmailList $list): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id) {
            abort(404);
        }

        $rules = [
            'email' => 'required|email|unique:subscribers,email,NULL,id,list_id,' . $list->id,
            'first_name' => 'nullable|string|max:255',
            'last_name' => 'nullable|string|max:255',
        ];

        foreach ($list->customFields as $field) {
            $fieldRules = $field->is_required ? ['required'] : ['nullable'];
            if ($field->field_type === 'email') $fieldRules[] = 'email';
            elseif ($field->field_type === 'number') $fieldRules[] = 'numeric';
            else $fieldRules[] = 'string';
            $rules['custom_fields.' . $field->field_name] = $fieldRules;
        }

        $validated = $request->validate($rules);

        $list->subscribers()->create([
            'email' => $validated['email'],
            'first_name' => $validated['first_name'] ?? null,
            'last_name' => $validated['last_name'] ?? null,
            'status' => 'active',
            'custom_fields' => $validated['custom_fields'] ?? [],
            'subscribed_at' => now(),
        ]);

        return redirect()->route('brands.lists.subscribers.index', [$brand, $list])
            ->with('success', 'Subscriber added successfully.');
    }

    /**
     * Show the form for editing a subscriber.
     */
    public function edit(Brand $brand, EmailList $list, Subscriber $subscriber): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id || $subscriber->list_id !== $list->id) {
            abort(404);
        }

        return Inertia::render('Subscribers/Edit', [
            'subscriber' => [
                'id' => $subscriber->id,
                'email' => $subscriber->email,
                'first_name' => $subscriber->first_name,
                'last_name' => $subscriber->last_name,
                'status' => $subscriber->status,
                'custom_fields' => $subscriber->custom_fields ?? [],
            ],
            'customFields' => $list->customFields,
            'list' => $list->only('id', 'name'),
            'brand' => $brand->only('id', 'name', 'brand_logo', 'from_name', 'from_email'),
        ]);
    }

    /**
     * Update the specified subscriber.
     */
    public function update(Request $request, Brand $brand, EmailList $list, Subscriber $subscriber): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id || $subscriber->list_id !== $list->id) {
            abort(404);
        }

        $rules = [
            'email' => 'required|email|unique:subscribers,email,' . $subscriber->id . ',id,list_id,' . $list->id,
            'first_name' => 'nullable|string|max:255',
            'last_name' => 'nullable|string|max:255',
            'status' => 'required|in:active,unsubscribed,bounced',
        ];

        foreach ($list->customFields as $field) {
            $fieldRules = $field->is_required ? ['required'] : ['nullable'];
            if ($field->field_type === 'email') $fieldRules[] = 'email';
            elseif ($field->field_type === 'number') $fieldRules[] = 'numeric';
            else $fieldRules[] = 'string';
            $rules['custom_fields.' . $field->field_name] = $fieldRules;
        }

        $validated = $request->validate($rules);

        $subscriber->update([
            'email' => $validated['email'],
            'first_name' => $validated['first_name'] ?? null,
            'last_name' => $validated['last_name'] ?? null,
            'status' => $validated['status'],
            'custom_fields' => $validated['custom_fields'] ?? [],
        ]);

        return redirect()->route('brands.lists.subscribers.index', [$brand, $list])
            ->with('success', 'Subscriber updated successfully.');
    }

    /**
     * Remove the specified subscriber.
     */
    public function destroy(Brand $brand, EmailList $list, Subscriber $subscriber): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id || $subscriber->list_id !== $list->id) {
            abort(404);
        }

        $subscriber->delete();

        return redirect()->route('brands.lists.subscribers.index', [$brand, $list])
            ->with('success', 'Subscriber deleted successfully.');
    }

    /**
     * Show CSV import form.
     */
    public function import(Brand $brand, EmailList $list): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id) {
            abort(404);
        }

        $expectedHeaders = ['email', 'first_name', 'last_name'];
        foreach ($list->customFields as $field) {
            $expectedHeaders[] = $field->field_name;
        }

        return Inertia::render('Subscribers/Import', [
            'expectedHeaders' => $expectedHeaders,
            'customFields' => $list->customFields,
            'list' => $list->only('id', 'name'),
            'brand' => $brand->only('id', 'name', 'brand_logo', 'from_name', 'from_email'),
        ]);
    }

    /**
     * Process CSV import.
     */
    public function processImport(Request $request, Brand $brand, EmailList $list): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($list->brand_id !== $brand->id) {
            abort(404);
        }

        $request->validate([
            'csv_file' => 'required|file|mimes:csv,txt|max:10240',
        ]);

        $file = $request->file('csv_file');
        $csvData = array_map('str_getcsv', file($file->getRealPath()));
        
        $headers = array_map('trim', array_shift($csvData));

        $expectedHeaders = ['email', 'first_name', 'last_name'];
        foreach ($list->customFields as $field) {
            $expectedHeaders[] = $field->field_name;
        }

        if ($headers !== $expectedHeaders) {
            return back()->withErrors([
                'csv_file' => 'CSV headers must match: ' . implode(', ', $expectedHeaders)
            ]);
        }

        $imported = 0;
        $skipped = 0;

        foreach ($csvData as $row) {
            if (count($row) !== count($headers)) {
                $skipped++;
                continue;
            }

            $data = array_combine($headers, $row);
            
            if ($list->subscribers()->where('email', $data['email'])->exists()) {
                $skipped++;
                continue;
            }

            $customFieldsData = [];
            foreach ($list->customFields as $field) {
                if (isset($data[$field->field_name])) {
                    $customFieldsData[$field->field_name] = $data[$field->field_name];
                }
            }

            try {
                $list->subscribers()->create([
                    'email' => $data['email'],
                    'first_name' => $data['first_name'] ?? null,
                    'last_name' => $data['last_name'] ?? null,
                    'status' => 'active',
                    'custom_fields' => $customFieldsData,
                    'subscribed_at' => now(),
                ]);
                $imported++;
            } catch (\Exception $e) {
                $skipped++;
            }
        }

        return redirect()->route('brands.lists.subscribers.index', [$brand, $list])
            ->with('success', "Imported {$imported} subscribers, skipped {$skipped}.");
    }

    /**
     * Handle unsubscribe request.
     */
    public function unsubscribe($subscriberId, $campaignId, $token)
    {
        $subscriber = Subscriber::findOrFail($subscriberId);
        $campaign = Campaign::findOrFail($campaignId);
        
        // Verify token
        $expectedToken = md5($subscriber->email . config('app.key'));
        if ($token !== $expectedToken) {
            abort(403, 'Invalid unsubscribe token');
        }

        // Track unsubscribe
        CampaignUnsubscribe::create([
            'campaign_id' => $campaign->id,
            'subscriber_id' => $subscriber->id,
            'ip_address' => request()->ip(),
        ]);

        // Increment campaign unsubscribe count
        $campaign->increment('total_unsubscribes');

        // Update subscriber status
        $subscriber->update(['status' => 'unsubscribed']);

        // Broadcast stats update
        broadcast(new \App\Events\CampaignStatsUpdated($campaign->fresh()));

        return view('unsubscribe-success', [
            'email' => $subscriber->email
        ]);
    }
}
