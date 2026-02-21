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
        // Main automation workflows table
        Schema::create('automation_workflows', function (Blueprint $table) {
            $table->id();
            $table->foreignId('brand_id')->constrained()->onDelete('cascade');
            $table->string('name');
            $table->text('description')->nullable();
            $table->enum('status', ['draft', 'active', 'paused', 'archived'])->default('draft');
            $table->json('canvas_data')->nullable(); // Store canvas state (positions, zoom, etc)
            $table->integer('version')->default(1);
            $table->timestamp('published_at')->nullable();
            $table->integer('total_entered')->default(0); // Stats: contacts entered
            $table->integer('total_completed')->default(0); // Stats: completed workflow
            $table->integer('total_active')->default(0); // Stats: currently in workflow
            $table->timestamps();
            $table->softDeletes();
            
            $table->index(['brand_id', 'status']);
        });

        // Individual nodes in workflows
        Schema::create('automation_nodes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workflow_id')->constrained('automation_workflows')->onDelete('cascade');
            $table->string('node_id'); // Unique ID for canvas (UUID)
            $table->enum('type', ['trigger', 'action', 'condition', 'logic']);
            $table->string('node_type'); // Specific type: email_opened, send_email, if_else, etc
            $table->string('label')->nullable();
            $table->json('config')->nullable(); // Node-specific configuration
            $table->json('position')->nullable(); // Canvas position {x, y}
            $table->integer('executions')->default(0); // Stats: how many times executed
            $table->integer('successes')->default(0); // Stats: successful executions
            $table->integer('failures')->default(0); // Stats: failed executions
            $table->timestamps();
            
            $table->index(['workflow_id', 'node_id']);
        });

        // Connections between nodes
        Schema::create('automation_connections', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workflow_id')->constrained('automation_workflows')->onDelete('cascade');
            $table->string('connection_id'); // Unique ID for canvas
            $table->string('source_node_id'); // References automation_nodes.node_id
            $table->string('target_node_id');
            $table->string('source_handle')->nullable(); // For conditional branches (yes/no)
            $table->string('target_handle')->nullable();
            $table->timestamps();
            
            $table->index('workflow_id');
        });

        // Execution instances per contact
        Schema::create('automation_executions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workflow_id')->constrained('automation_workflows')->onDelete('cascade');
            $table->foreignId('subscriber_id')->constrained()->onDelete('cascade');
            $table->string('current_node_id')->nullable(); // Which node contact is at
            $table->enum('status', ['waiting', 'running', 'completed', 'failed', 'cancelled'])->default('running');
            $table->json('state_data')->nullable(); // Store execution state/variables
            $table->timestamp('started_at');
            $table->timestamp('completed_at')->nullable();
            $table->timestamp('next_execution_at')->nullable(); // For scheduled waits
            $table->text('error_message')->nullable();
            $table->integer('retry_count')->default(0);
            $table->timestamps();
            
            $table->index(['workflow_id', 'status']);
            $table->index(['subscriber_id', 'workflow_id']);
            $table->index('next_execution_at');
        });

        // Detailed execution logs
        Schema::create('automation_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('execution_id')->constrained('automation_executions')->onDelete('cascade');
            $table->string('node_id');
            $table->string('node_type');
            $table->enum('status', ['pending', 'success', 'failed', 'skipped'])->default('pending');
            $table->text('message')->nullable();
            $table->json('data')->nullable(); // Action-specific data
            $table->timestamp('executed_at')->nullable();
            $table->decimal('execution_time_ms', 10, 2)->nullable(); // Performance tracking
            $table->timestamps();
            
            $table->index(['execution_id', 'created_at']);
        });

        // Workflow triggers/events queue
        Schema::create('automation_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('brand_id')->constrained()->onDelete('cascade');
            $table->string('event_type'); // subscriber_added, email_opened, etc
            $table->foreignId('subscriber_id')->nullable()->constrained()->onDelete('cascade');
            $table->json('event_data')->nullable();
            $table->enum('status', ['pending', 'processed', 'failed'])->default('pending');
            $table->timestamp('processed_at')->nullable();
            $table->integer('retry_count')->default(0);
            $table->timestamps();
            
            $table->index(['brand_id', 'event_type', 'status']);
            $table->index('created_at');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('automation_events');
        Schema::dropIfExists('automation_logs');
        Schema::dropIfExists('automation_executions');
        Schema::dropIfExists('automation_connections');
        Schema::dropIfExists('automation_nodes');
        Schema::dropIfExists('automation_workflows');
    }
};
