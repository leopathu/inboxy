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
        Schema::create('suppression_list', function (Blueprint $table) {
            $table->id();
            $table->string('email')->nullable()->index();
            $table->string('domain')->nullable()->index();
            $table->enum('type', ['email', 'domain'])->index();
            $table->enum('reason', ['bounce', 'spam', 'unsubscribe', 'manual', 'complaint'])->index();
            $table->text('notes')->nullable();
            $table->unsignedBigInteger('brand_id')->nullable()->index();
            $table->unsignedBigInteger('added_by')->nullable();
            $table->timestamp('suppressed_at')->useCurrent();
            $table->timestamps();

            // Foreign keys
            $table->foreign('brand_id')->references('id')->on('brands')->onDelete('cascade');
            $table->foreign('added_by')->references('id')->on('users')->onDelete('set null');

            // Unique constraints - prevent duplicate suppressions
            $table->unique(['email', 'brand_id'], 'unique_email_brand');
            $table->unique(['domain', 'brand_id'], 'unique_domain_brand');

            // Index for fast lookups during send
            $table->index(['type', 'brand_id'], 'type_brand_idx');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('suppression_list');
    }
};
