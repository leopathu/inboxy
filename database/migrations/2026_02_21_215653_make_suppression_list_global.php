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
        Schema::table('suppression_list', function (Blueprint $table) {
            // Drop brand-specific unique constraints
            $table->dropUnique('unique_email_brand');
            $table->dropUnique('unique_domain_brand');
            
            // Drop brand foreign key
            $table->dropForeign(['brand_id']);
            
            // Drop brand_id column (making it fully global)
            $table->dropColumn('brand_id');
            
            // Add global unique constraints
            $table->unique('email', 'unique_email_global');
            $table->unique('domain', 'unique_domain_global');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('suppression_list', function (Blueprint $table) {
            // Restore brand_id column
            $table->unsignedBigInteger('brand_id')->nullable()->index()->after('notes');
            
            // Restore foreign key
            $table->foreign('brand_id')->references('id')->on('brands')->onDelete('cascade');
            
            // Drop global unique constraints
            $table->dropUnique('unique_email_global');
            $table->dropUnique('unique_domain_global');
            
            // Restore brand-specific unique constraints
            $table->unique(['email', 'brand_id'], 'unique_email_brand');
            $table->unique(['domain', 'brand_id'], 'unique_domain_brand');
        });
    }
};
