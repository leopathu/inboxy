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
        Schema::table('campaigns', function (Blueprint $table) {
            $table->integer('total_unsubscribes')->default(0)->after('total_clicks');
            $table->integer('total_bounces')->default(0)->after('total_unsubscribes');
            $table->integer('total_spam_reports')->default(0)->after('total_bounces');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropColumn(['total_unsubscribes', 'total_bounces', 'total_spam_reports']);
        });
    }
};
