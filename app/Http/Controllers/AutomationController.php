<?php

namespace App\Http\Controllers;

use App\Models\Brand;
use App\Models\AutomationWorkflow;
use App\Models\AutomationNode;
use App\Models\AutomationConnection;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

class AutomationController extends Controller
{
    /**
     * Display a listing of automation workflows.
     */
    public function index(Brand $brand): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        $automations = AutomationWorkflow::where('brand_id', $brand->id)
            ->withCount(['executions', 'activeExecutions'])
            ->orderBy('created_at', 'desc')
            ->get();

        return Inertia::render('Automations/Index', [
            'brand' => $brand->only('id', 'name', 'brand_logo'),
            'automations' => $automations,
        ]);
    }

    /**
     * Show the form for creating a new automation.
     */
    public function create(Brand $brand): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        // Get lists for trigger configuration
        $lists = $brand->lists()->select('id', 'name')->get();
        
        // Get campaigns saved as templates for email actions
        $templates = $brand->campaigns()
            ->where('save_as_template', true)
            ->select('id', 'subject_line', 'from_name', 'from_email', 'message')
            ->get();

        return Inertia::render('Automations/Builder', [
            'brand' => $brand->only('id', 'name', 'brand_logo'),
            'automation' => null,
            'lists' => $lists,
            'templates' => $templates,
        ]);
    }

    /**
     * Store a newly created automation.
     */
    public function store(Request $request, Brand $brand): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        $validated = $request->validate([
            'name' => 'nullable|string|max:255',
            'description' => 'nullable|string',
            'canvas_data' => 'nullable|array',
            'nodes' => 'nullable|array',
            'connections' => 'nullable|array',
        ]);

        $automation = AutomationWorkflow::create([
            'brand_id' => $brand->id,
            'name' => $validated['name'] ?? 'Untitled Automation',
            'description' => $validated['description'] ?? null,
            'status' => 'draft',
            'canvas_data' => $validated['canvas_data'] ?? null,
        ]);

        // Save nodes if provided
        if (!empty($validated['nodes'])) {
            foreach ($validated['nodes'] as $nodeData) {
                AutomationNode::create([
                    'workflow_id' => $automation->id,
                    'node_id' => $nodeData['node_id'],
                    'type' => $nodeData['type'],
                    'node_type' => $nodeData['node_type'],
                    'config' => $nodeData['config'] ?? null,
                    'position' => $nodeData['position'] ?? null,
                ]);
            }
        }

        // Save connections if provided
        if (!empty($validated['connections'])) {
            foreach ($validated['connections'] as $connData) {
                AutomationConnection::create([
                    'workflow_id' => $automation->id,
                    'connection_id' => $connData['connection_id'] ?? 'conn_' . uniqid(),
                    'source_node_id' => $connData['source_node_id'],
                    'target_node_id' => $connData['target_node_id'],
                    'source_handle' => $connData['source_handle'] ?? 'default',
                    'target_handle' => $connData['target_handle'] ?? 'default',
                ]);
            }
        }

        return redirect()->route('brands.automations.edit', [$brand, $automation])
            ->with('success', 'Automation created successfully.');
    }

    /**
     * Display the specified automation.
     */
    public function show(Brand $brand, AutomationWorkflow $automation): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        $automation->load(['nodes', 'connections']);

        return Inertia::render('Automations/Show', [
            'brand' => $brand->only('id', 'name', 'brand_logo'),
            'automation' => $automation,
        ]);
    }

    /**
     * Show the form for editing the specified automation.
     */
    public function edit(Brand $brand, AutomationWorkflow $automation): Response
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        $automation->load(['nodes', 'connections']);

        // Get lists for trigger configuration
        $lists = $brand->lists()->select('id', 'name')->get();
        
        // Get campaigns saved as templates for email actions
        $templates = $brand->campaigns()
            ->where('save_as_template', true)
            ->select('id', 'subject_line', 'from_name', 'from_email', 'message')
            ->get();

        return Inertia::render('Automations/Builder', [
            'brand' => $brand->only('id', 'name', 'brand_logo'),
            'automation' => $automation,
            'lists' => $lists,
            'templates' => $templates,
        ]);
    }

    /**
     * Update the specified automation.
     */
    public function update(Request $request, Brand $brand, AutomationWorkflow $automation): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        $validated = $request->validate([
            'name' => 'nullable|string|max:255',
            'description' => 'nullable|string',
            'canvas_data' => 'nullable|array',
            'nodes' => 'nullable|array',
            'connections' => 'nullable|array',
        ]);

        $automation->update([
            'name' => $validated['name'] ?? $automation->name,
            'description' => $validated['description'] ?? $automation->description,
            'canvas_data' => $validated['canvas_data'] ?? $automation->canvas_data,
        ]);

        // Update nodes
        if (isset($validated['nodes'])) {
            // Delete existing nodes
            $automation->nodes()->delete();
            
            // Create new nodes
            foreach ($validated['nodes'] as $nodeData) {
                AutomationNode::create([
                    'workflow_id' => $automation->id,
                    'node_id' => $nodeData['node_id'],
                    'type' => $nodeData['type'],
                    'node_type' => $nodeData['node_type'],
                    'config' => $nodeData['config'] ?? null,
                    'position' => $nodeData['position'] ?? null,
                ]);
            }
        }

        // Update connections
        if (isset($validated['connections'])) {
            // Delete existing connections
            $automation->connections()->delete();
            
            // Create new connections
            foreach ($validated['connections'] as $connData) {
                AutomationConnection::create([
                    'workflow_id' => $automation->id,
                    'connection_id' => $connData['connection_id'] ?? 'conn_' . uniqid(),
                    'source_node_id' => $connData['source_node_id'],
                    'target_node_id' => $connData['target_node_id'],
                    'source_handle' => $connData['source_handle'] ?? 'default',
                    'target_handle' => $connData['target_handle'] ?? 'default',
                ]);
            }
        }

        return back()->with('success', 'Automation updated successfully.');
    }

    /**
     * Remove the specified automation.
     */
    public function destroy(Brand $brand, AutomationWorkflow $automation): RedirectResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        $automation->delete();

        return redirect()->route('brands.automations.index', $brand)
            ->with('success', 'Automation deleted successfully.');
    }

    /**
     * Publish automation workflow.
     */
    public function publish(Brand $brand, AutomationWorkflow $automation): JsonResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        // Validate workflow before publishing
        $validation = $this->validateWorkflow($automation);
        
        if (!$validation['valid']) {
            return response()->json([
                'success' => false,
                'errors' => $validation['errors'],
            ], 422);
        }

        $automation->update([
            'status' => 'active',
            'published_at' => now(),
            'version' => $automation->version + 1,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'Automation published successfully.',
        ]);
    }

    /**
     * Pause automation workflow.
     */
    public function pause(Brand $brand, AutomationWorkflow $automation): JsonResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        $automation->update(['status' => 'paused']);

        return response()->json([
            'success' => true,
            'message' => 'Automation paused successfully.',
        ]);
    }

    /**
     * Resume automation workflow.
     */
    public function resume(Brand $brand, AutomationWorkflow $automation): JsonResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        $automation->update(['status' => 'active']);

        return response()->json([
            'success' => true,
            'message' => 'Automation resumed successfully.',
        ]);
    }

    /**
     * Get automation statistics.
     */
    public function stats(Brand $brand, AutomationWorkflow $automation): JsonResponse
    {
        if (!auth()->user()->isAdmin() && !auth()->user()->brands->contains($brand->id)) {
            abort(403);
        }

        if ($automation->brand_id !== $brand->id) {
            abort(404);
        }

        return response()->json([
            'total_entered' => $automation->total_entered,
            'total_completed' => $automation->total_completed,
            'total_active' => $automation->total_active,
            'nodes' => $automation->nodes->map(function ($node) {
                return [
                    'node_id' => $node->node_id,
                    'executions' => $node->executions,
                    'successes' => $node->successes,
                    'failures' => $node->failures,
                    'success_rate' => $node->executions > 0 
                        ? round(($node->successes / $node->executions) * 100, 2) 
                        : 0,
                ];
            }),
        ]);
    }

    /**
     * Validate workflow before publishing.
     */
    private function validateWorkflow(AutomationWorkflow $automation): array
    {
        $errors = [];
        
        $automation->load(['nodes', 'connections']);

        // Check if workflow has nodes
        if ($automation->nodes->isEmpty()) {
            $errors[] = 'Workflow must have at least one node.';
        }

        // Check for trigger node
        $hasTrigger = $automation->nodes->where('type', 'trigger')->isNotEmpty();
        if (!$hasTrigger) {
            $errors[] = 'Workflow must have at least one trigger node.';
        }

        // Check for disconnected nodes (except single trigger)
        $nodeIds = $automation->nodes->pluck('node_id')->toArray();
        $connectedNodes = [];
        
        foreach ($automation->connections as $conn) {
            $connectedNodes[] = $conn->source_node_id;
            $connectedNodes[] = $conn->target_node_id;
        }
        
        $connectedNodes = array_unique($connectedNodes);
        $disconnectedNodes = array_diff($nodeIds, $connectedNodes);
        
        if (count($disconnectedNodes) > 1 || (count($disconnectedNodes) === 1 && !$hasTrigger)) {
            $errors[] = 'All nodes must be connected.';
        }

        // Validate each node has required configuration
        foreach ($automation->nodes as $node) {
            if (empty($node->config) && in_array($node->node_type, ['send_email', 'send_sms', 'wait_time'])) {
                $errors[] = "Node '{$node->label}' is missing required configuration.";
            }
        }

        return [
            'valid' => empty($errors),
            'errors' => $errors,
        ];
    }
}
