<?php

namespace App\Services;

use App\Models\SuppressionList;
use Illuminate\Support\Facades\Log;

class EmailService
{
    /**
     * Check if an email should be suppressed before sending
     *
     * @param string $email
     * @return array ['allowed' => bool, 'reason' => string|null]
     */
    public static function canSendTo(string $email): array
    {
        // Check if email is suppressed
        if (SuppressionList::isEmailSuppressed($email)) {
            $suppression = SuppressionList::query()
                ->where(function ($q) use ($email) {
                    $domain = self::extractDomain($email);
                    $q->where(function ($subQ) use ($email) {
                        $subQ->where('type', 'email')->where('email', $email);
                    })->orWhere(function ($subQ) use ($domain) {
                        $subQ->where('type', 'domain')->where('domain', $domain);
                    });
                })
                ->first();

            $reason = $suppression ? "Suppressed ({$suppression->reason})" : 'Suppressed';

            Log::info("Email blocked by suppression list", [
                'email' => $email,
                'reason' => $suppression?->reason,
            ]);

            return [
                'allowed' => false,
                'reason' => $reason,
                'suppression' => $suppression,
            ];
        }

        return [
            'allowed' => true,
            'reason' => null,
        ];
    }

    /**
     * Filter a list of emails, removing suppressed ones
     *
     * @param array $emails Array of email addresses
     * @return array ['allowed' => array, 'blocked' => array]
     */
    public static function filterEmails(array $emails): array
    {
        $allowed = [];
        $blocked = [];

        foreach ($emails as $email) {
            $check = self::canSendTo($email);
            
            if ($check['allowed']) {
                $allowed[] = $email;
            } else {
                $blocked[] = [
                    'email' => $email,
                    'reason' => $check['reason'],
                ];
            }
        }

        return [
            'allowed' => $allowed,
            'blocked' => $blocked,
        ];
    }

    /**
     * Filter subscribers, removing those with suppressed emails
     *
     * @param \Illuminate\Database\Eloquent\Collection $subscribers
     * @return array ['allowed' => Collection, 'blocked' => array]
     */
    public static function filterSubscribers($subscribers): array
    {
        $allowed = collect();
        $blocked = [];

        foreach ($subscribers as $subscriber) {
            $check = self::canSendTo($subscriber->email);
            
            if ($check['allowed']) {
                $allowed->push($subscriber);
            } else {
                $blocked[] = [
                    'subscriber' => $subscriber,
                    'email' => $subscriber->email,
                    'reason' => $check['reason'],
                ];
            }
        }

        return [
            'allowed' => $allowed,
            'blocked' => $blocked,
        ];
    }

    /**
     * Extract domain from email
     */
    private static function extractDomain(string $email): string
    {
        $parts = explode('@', $email);
        return $parts[1] ?? '';
    }
}
