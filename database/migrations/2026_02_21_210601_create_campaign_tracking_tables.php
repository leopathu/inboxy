<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // Campaign opens tracking
        Schema::create('campaign_opens', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained()->onDelete('cascade');
            $table->foreignId('subscriber_id')->constrained()->onDelete('cascade');
            $table->string('ip_address')->nullable();
            $table->string('user_agent')->nullable();
            $table->string('country')->nullable();
            $table->string('city')->nullable();
            $table->timestamps();
            
            $table->index(['campaign_id', 'subscriber_id']);
        });

        // Campaign clicks tracking
        Schema::create('campaign_clicks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained()->onDelete('cascade');
            $table->foreignId('subscriber_id')->constrained()->onDelete('cascade');
            $table->text('url');
            $table->string('ip_address')->nullable();
            $table->string('user_agent')->nullable();
            $table->string('country')->nullable();
            $table->string('city')->nullable();
            $table->timestamps();
            
            $table->index(['campaign_id', 'subscriber_id']);
            $table->index('campaign_id');
        });

        // Campaign unsubscribes tracking
        Schema::create('campaign_unsubscribes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained()->onDelete('cascade');
            $table->foreignId('subscriber_id')->constrained()->onDelete('cascade');
            $table->string('ip_address')->nullable();
            $table->timestamps();
            
            $table->index('campaign_id');
        });

        // Campaign bounces tracking
        Schema::create('campaign_bounces', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained()->onDelete('cascade');
            $table->foreignId('subscriber_id')->constrained()->onDelete('cascade');
            $table->enum('type', ['hard', 'soft'])->default('soft');
            $table->text('reason')->nullable();
            $table->timestamps();
            
            $table->index('campaign_id');
        });

        // Campaign spam reports tracking
        Schema::create('campaign_spam_reports', function (Blueprint $table) {
            $table->id();
            $table->foreignId('campaign_id')->constrained()->onDelete('cascade');
            $table->foreignId('subscriber_id')->constrained()->onDelete('cascade');
            $table->string('ip_address')->nullable();
            $table->timestamps();
            
            $table->index('campaign_id');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('campaign_spam_reports');
        Schema::dropIfExists('campaign_bounces');
        Schema::dropIfExists('campaign_unsubscribes');
        Schema::dropIfExists('campaign_clicks');
        Schema::dropIfExists('campaign_opens');
    }
};
