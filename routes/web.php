<?php

use App\Http\Controllers\ProfileController;
use App\Http\Controllers\SettingController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\BrandController;
use App\Http\Controllers\BrandDashboardController;
use App\Http\Controllers\ListController;
use App\Http\Controllers\SubscriberController;
use App\Http\Controllers\CampaignController;
use App\Http\Controllers\AutomationController;
use App\Http\Controllers\SuppressionListController;
use Illuminate\Foundation\Application;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;

Route::get('/', function () {
    return redirect()->route('brands.index');
})->middleware(['auth', 'verified'])->name('dashboard');

Route::middleware('auth')->group(function () {
    Route::get('/profile', [ProfileController::class, 'edit'])->name('profile.edit');
    Route::patch('/profile', [ProfileController::class, 'update'])->name('profile.update');
    Route::delete('/profile', [ProfileController::class, 'destroy'])->name('profile.destroy');

    // Brand management routes (admin only)
    Route::resource('brands', BrandController::class);
    
    // Brand dashboard
    Route::get('/brands/{brand}/dashboard', [BrandDashboardController::class, 'index'])->name('brands.dashboard');
    
    // Global suppression list management routes
    Route::get('/suppression-list', [SuppressionListController::class, 'index'])->name('suppression-list.index');
    Route::post('/suppression-list', [SuppressionListController::class, 'store'])->name('suppression-list.store');
    Route::delete('/suppression-list/{suppression}', [SuppressionListController::class, 'destroy'])->name('suppression-list.destroy');
    Route::post('/suppression-list/bulk-import', [SuppressionListController::class, 'bulkImport'])->name('suppression-list.bulk-import');
    Route::get('/suppression-list/export', [SuppressionListController::class, 'export'])->name('suppression-list.export');
    
    // User management routes within brand context
    Route::resource('brands.users', UserController::class)->except(['show']);
    
    // List management routes within brand context
    Route::resource('brands.lists', ListController::class)->except(['show', 'create']);
    Route::get('/brands/{brand}/lists/{list}/custom-fields', [ListController::class, 'customFields'])->name('brands.lists.custom-fields.index');
    Route::post('/brands/{brand}/lists/{list}/custom-fields', [ListController::class, 'updateCustomFields'])->name('brands.lists.custom-fields');
    
    // Subscriber management routes within list context
    Route::resource('brands.lists.subscribers', SubscriberController::class)->except(['show']);
    Route::get('/brands/{brand}/lists/{list}/subscribers/import', [SubscriberController::class, 'import'])->name('brands.lists.subscribers.import');
    Route::post('/brands/{brand}/lists/{list}/subscribers/import', [SubscriberController::class, 'processImport'])->name('brands.lists.subscribers.process-import');
    
    // Campaign management routes within brand context
    Route::resource('brands.campaigns', CampaignController::class)->except(['show']);
    Route::post('/brands/{brand}/campaigns/{campaign}/send-test', [CampaignController::class, 'sendTest'])->name('brands.campaigns.send-test');
    Route::get('/brands/{brand}/campaigns/{campaign}/reports', [CampaignController::class, 'reports'])->name('brands.campaigns.reports');
    
    // Automation management routes within brand context
    Route::resource('brands.automations', AutomationController::class);
    Route::post('/brands/{brand}/automations/{automation}/publish', [AutomationController::class, 'publish'])->name('brands.automations.publish');
    Route::post('/brands/{brand}/automations/{automation}/pause', [AutomationController::class, 'pause'])->name('brands.automations.pause');
    Route::post('/brands/{brand}/automations/{automation}/resume', [AutomationController::class, 'resume'])->name('brands.automations.resume');
    Route::get('/brands/{brand}/automations/{automation}/stats', [AutomationController::class, 'stats'])->name('brands.automations.stats');
    
    // Select brand route
    Route::post('/select-brand/{brand}', function ($brandId) {
        session(['selected_brand_id' => $brandId]);
        return back();
    })->name('select-brand');

    // Settings routes (admin only)
    Route::get('/settings', [SettingController::class, 'index'])->name('settings.index');
    Route::post('/settings', [SettingController::class, 'update'])->name('settings.update');
});

require __DIR__.'/auth.php';

// Public routes for campaign tracking
Route::get('/campaigns/{campaign}/track/open/{subscriber}', [CampaignController::class, 'trackOpen'])->name('campaigns.track.open');
Route::get('/campaigns/{campaign}/track/click/{subscriber}', [CampaignController::class, 'trackClick'])->name('campaigns.track.click');
Route::post('/campaigns/{campaign}/bounce', [CampaignController::class, 'handleBounce'])->name('campaigns.handle-bounce');
Route::get('/subscribers/{subscriber}/unsubscribe/{campaign}/{token}', [SubscriberController::class, 'unsubscribe'])->name('subscribers.unsubscribe');
