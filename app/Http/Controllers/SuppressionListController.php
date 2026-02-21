<?php

namespace App\Http\Controllers;

use App\Models\SuppressionList;
use Illuminate\Http\Request;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

class SuppressionListController extends Controller
{
    /**
     * Display suppression list (global)
     */
    public function index(): Response
    {
        $suppressions = SuppressionList::query()
            ->with('addedBy:id,name')
            ->orderBy('suppressed_at', 'desc')
            ->paginate(50);

        return Inertia::render('SuppressionList/Index', [
            'suppressions' => $suppressions,
        ]);
    }

    /**
     * Store a new suppression
     */
    public function store(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'type' => 'required|in:email,domain',
            'value' => 'required|string|max:255',
            'reason' => 'required|in:bounce,spam,unsubscribe,manual,complaint',
            'notes' => 'nullable|string|max:1000',
        ]);

        if ($validated['type'] === 'email') {
            // Validate email format
            $request->validate([
                'value' => 'email',
            ]);

            SuppressionList::suppressEmail(
                $validated['value'],
                $validated['reason'],
                auth()->id(),
                $validated['notes'] ?? null
            );
        } else {
            SuppressionList::suppressDomain(
                $validated['value'],
                $validated['reason'],
                auth()->id(),
                $validated['notes'] ?? null
            );
        }

        return back()->with('success', ucfirst($validated['type']) . ' added to suppression list.');
    }

    /**
     * Remove a suppression
     */
    public function destroy(SuppressionList $suppression): RedirectResponse
    {
        $suppression->delete();

        return back()->with('success', 'Suppression removed.');
    }

    /**
     * Bulk import suppressions from CSV
     */
    public function bulkImport(Request $request): RedirectResponse
    {
        $request->validate([
            'file' => 'required|file|mimes:csv,txt|max:10240', // 10MB max
            'reason' => 'required|in:bounce,spam,unsubscribe,manual,complaint',
        ]);

        $file = $request->file('file');
        $reason = $request->input('reason');
        
        $handle = fopen($file->getPathname(), 'r');
        $imported = 0;
        $skipped = 0;

        // Skip header row if present
        $firstRow = fgetcsv($handle);
        if (!filter_var($firstRow[0], FILTER_VALIDATE_EMAIL) && strpos($firstRow[0], '@') === false) {
            // First row is header, continue
        } else {
            // First row is data, rewind
            rewind($handle);
        }

        while (($row = fgetcsv($handle)) !== false) {
            $value = trim($row[0]);
            
            if (empty($value)) {
                continue;
            }

            try {
                if (filter_var($value, FILTER_VALIDATE_EMAIL)) {
                    SuppressionList::suppressEmail($value, $reason, auth()->id());
                    $imported++;
                } elseif (strpos($value, '@') === 0 || strpos($value, '.') !== false) {
                    // Domain (starts with @ or contains dot)
                    $domain = ltrim($value, '@');
                    SuppressionList::suppressDomain($domain, $reason, auth()->id());
                    $imported++;
                } else {
                    $skipped++;
                }
            } catch (\Exception $e) {
                $skipped++;
            }
        }

        fclose($handle);

        return back()->with('success', "Imported {$imported} suppression(s). Skipped {$skipped}.");
    }

    /**
     * Export suppressions to CSV
     */
    public function export()
    {
        $suppressions = SuppressionList::query()
            ->orderBy('suppressed_at', 'desc')
            ->get();

        $filename = "suppression-list-" . date('Y-m-d') . '.csv';

        $headers = [
            'Content-Type' => 'text/csv',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
        ];

        $callback = function() use ($suppressions) {
            $file = fopen('php://output', 'w');
            fputcsv($file, ['Type', 'Value', 'Reason', 'Date', 'Notes']);

            foreach ($suppressions as $suppression) {
                fputcsv($file, [
                    $suppression->type,
                    $suppression->type === 'email' ? $suppression->email : $suppression->domain,
                    $suppression->reason,
                    $suppression->suppressed_at->format('Y-m-d H:i:s'),
                    $suppression->notes ?? '',
                ]);
            }

            fclose($file);
        };

        return response()->stream($callback, 200, $headers);
    }
}
