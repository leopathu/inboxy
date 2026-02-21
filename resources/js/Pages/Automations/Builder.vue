<script setup>
import { ref, computed, watch, onMounted } from 'vue';
import { Head, Link, router } from '@inertiajs/vue3';
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { VueFlow, useVueFlow, Panel } from '@vue-flow/core';
import { Background } from '@vue-flow/background';
import { Controls } from '@vue-flow/controls';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@vue-flow/controls/dist/style.css';

const props = defineProps({
    brand: Object,
    automation: Object,
    errors: Object,
});

// Node library categories and types
const nodeCategories = {
    triggers: {
        label: 'Triggers',
        color: 'blue',
        nodes: [
            { type: 'subscriber_added', label: 'Subscriber Added', icon: 'M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z' },
            { type: 'email_opened', label: 'Email Opened', icon: 'M3 19v-8.93a2 2 0 01.89-1.664l7-4.666a2 2 0 012.22 0l7 4.666A2 2 0 0121 10.07V19M3 19a2 2 0 002 2h14a2 2 0 002-2M3 19l6.75-4.5M21 19l-6.75-4.5M3 10l6.75 4.5M21 10l-6.75 4.5m0 0l-1.14.76a2 2 0 01-2.22 0l-1.14-.76' },
            { type: 'email_clicked', label: 'Email Clicked', icon: 'M15 15l-2 5L9 9l11 4-5 2zm0 0l5 5M7.188 2.239l.777 2.897M5.136 7.965l-2.898-.777M13.95 4.05l-2.122 2.122m-5.657 5.656l-2.12 2.122' },
            { type: 'tag_added', label: 'Tag Added', icon: 'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z' },
            { type: 'birthday', label: 'Birthday', icon: 'M21 15.546c-.523 0-1.046.151-1.5.454a2.704 2.704 0 01-3 0 2.704 2.704 0 00-3 0 2.704 2.704 0 01-3 0 2.704 2.704 0 00-3 0 2.704 2.704 0 01-3 0 2.701 2.701 0 00-1.5-.454M9 6v2m3-2v2m3-2v2M9 3h.01M12 3h.01M15 3h.01M21 21v-7a2 2 0 00-2-2H5a2 2 0 00-2 2v7h18zm-3-9v-2a2 2 0 00-2-2H8a2 2 0 00-2 2v2h12z' },
            { type: 'form_submitted', label: 'Form Submitted', icon: 'M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z' },
            { type: 'webhook_received', label: 'Webhook Received', icon: 'M8 9l3 3-3 3m5 0h3M5 20h14a2 2 0 002-2V6a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
        ]
    },
    actions: {
        label: 'Actions',
        color: 'green',
        nodes: [
            { type: 'send_email', label: 'Send Email', icon: 'M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z' },
            { type: 'send_sms', label: 'Send SMS', icon: 'M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z' },
            { type: 'add_tag', label: 'Add Tag', icon: 'M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z' },
            { type: 'remove_tag', label: 'Remove Tag', icon: 'M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636' },
            { type: 'update_field', label: 'Update Field', icon: 'M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z' },
            { type: 'move_to_list', label: 'Move to List', icon: 'M8 7h12M8 12h12m-12 5h12m-15-5h.01M3 7h.01M3 17h.01' },
            { type: 'call_webhook', label: 'Call Webhook', icon: 'M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14' },
            { type: 'wait_time', label: 'Wait (Time)', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
            { type: 'wait_until', label: 'Wait (Until)', icon: 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z' },
        ]
    },
    conditions: {
        label: 'Conditions',
        color: 'yellow',
        nodes: [
            { type: 'if_else', label: 'If/Else', icon: 'M8 7h12M8 12h12m-12 5h12m-15-5h.01M3 7h.01M3 17h.01' },
            { type: 'multi_condition', label: 'Multi Condition', icon: 'M4 6h16M4 12h16M4 18h16' },
            { type: 'ab_split', label: 'A/B Split', icon: 'M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7' },
            { type: 'time_condition', label: 'Time Condition', icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z' },
        ]
    }
};

// Vue Flow state
const { nodes, edges, addNodes, addEdges, removeNodes, removeEdges, onConnect, onNodeDragStop, updateNode, findNode } = useVueFlow();

// UI state
const selectedNode = ref(null);
const showNodeConfig = ref(false);
const nodeLibraryOpen = ref(true);
const saving = ref(false);
const publishing = ref(false);

// Node configuration forms
const nodeConfig = ref({});

// Initialize workflow from props
onMounted(() => {
    if (props.automation?.canvas_data) {
        nodes.value = props.automation.canvas_data.nodes || [];
        edges.value = props.automation.canvas_data.edges || [];
    }
});

// Handle node drag from library
const onDragStart = (event, nodeType, category) => {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/vueflow', JSON.stringify({ nodeType, category }));
};

// Handle drop on canvas
const onDrop = (event) => {
    event.preventDefault();
    const data = JSON.parse(event.dataTransfer.getData('application/vueflow'));
    
    // Get the canvas bounds to calculate position
    const flowBounds = event.currentTarget.getBoundingClientRect();
    const position = {
        x: event.clientX - flowBounds.left,
        y: event.clientY - flowBounds.top,
    };

    const nodeInfo = Object.values(nodeCategories)
        .flatMap(cat => cat.nodes)
        .find(n => n.type === data.nodeType);

    const newNode = {
        id: `node_${Date.now()}`,
        type: 'default',
        position,
        data: {
            label: nodeInfo.label,
            nodeType: data.nodeType,
            category: data.category,
            config: getDefaultConfig(data.nodeType),
        },
        class: `bg-${nodeCategories[data.category].color}-50 border-${nodeCategories[data.category].color}-400 border-2 rounded-lg shadow-md`,
    };

    addNodes([newNode]);
};

const onDragOver = (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
};

// Get default configuration for node type
const getDefaultConfig = (nodeType) => {
    const configs = {
        send_email: { template_id: null, subject: '', from_name: '' },
        send_sms: { message: '', from_number: '' },
        add_tag: { tag_id: null },
        remove_tag: { tag_id: null },
        update_field: { field_name: '', value: '' },
        move_to_list: { list_id: null, remove_from_current: false },
        wait_time: { duration: 1, unit: 'hours' },
        wait_until: { date_field: '', time: '09:00' },
        call_webhook: { url: '', method: 'POST', headers: {}, body: '' },
        if_else: { field: '', operator: 'equals', value: '' },
        multi_condition: { operator: 'all', conditions: [] },
        ab_split: { split_percentage: 50 },
        time_condition: { days: [], time_from: '09:00', time_to: '17:00' },
    };
    return configs[nodeType] || {};
};

// Handle node click
const onNodeClick = (event) => {
    selectedNode.value = event.node;
    nodeConfig.value = { ...event.node.data.config };
    showNodeConfig.value = true;
};

// Handle edge connection
onConnect((params) => {
    addEdges([{
        ...params,
        type: 'smoothstep',
        animated: true,
    }]);
});

// Save node configuration
const saveNodeConfig = () => {
    if (selectedNode.value) {
        updateNode(selectedNode.value.id, {
            data: {
                ...selectedNode.value.data,
                config: { ...nodeConfig.value },
            },
        });
        showNodeConfig.value = false;
        selectedNode.value = null;
    }
};

// Delete selected node
const deleteNode = () => {
    if (selectedNode.value && confirm('Delete this node?')) {
        removeNodes([selectedNode.value.id]);
        showNodeConfig.value = false;
        selectedNode.value = null;
    }
};

// Save workflow (draft)
const saveWorkflow = async () => {
    saving.value = true;
    try {
        const workflowData = {
            canvas_data: {
                nodes: nodes.value,
                edges: edges.value,
            },
            nodes: nodes.value.map(node => ({
                node_id: node.id,
                type: node.data.category === 'triggers' ? 'trigger' : node.data.category === 'actions' ? 'action' : 'condition',
                node_type: node.data.nodeType,
                config: node.data.config,
                position: node.position,
            })),
            connections: edges.value.map(edge => ({
                source_node_id: edge.source,
                target_node_id: edge.target,
                source_handle: edge.sourceHandle || 'default',
                target_handle: edge.targetHandle || 'default',
            })),
        };

        if (props.automation?.id) {
            router.put(route('brands.automations.update', [props.brand.id, props.automation.id]), workflowData);
        } else {
            router.post(route('brands.automations.store', props.brand.id), workflowData);
        }
    } finally {
        saving.value = false;
    }
};

// Publish workflow
const publishWorkflow = async () => {
    if (!confirm('Publishing will activate this automation. Continue?')) return;
    
    publishing.value = true;
    try {
        router.post(route('brands.automations.publish', [props.brand.id, props.automation.id]));
    } finally {
        publishing.value = false;
    }
};
</script>

<template>
    <Head :title="`${automation?.name || 'New Automation'} - ${brand.name}`" />

    <BrandLayout :brand="brand">
        <div class="h-[calc(100vh-8rem)] flex">
            <!-- Node Library Sidebar -->
            <div v-if="nodeLibraryOpen" class="w-64 bg-white border-r border-gray-200 overflow-y-auto flex-shrink-0">
                <div class="sticky top-0 bg-white border-b border-gray-200 p-4 flex items-center justify-between">
                    <h3 class="text-sm font-semibold text-gray-900">Node Library</h3>
                    <button @click="nodeLibraryOpen = false" class="text-gray-400 hover:text-gray-500">
                        <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>
                </div>

                <div class="p-4 space-y-6">
                    <div v-for="(category, key) in nodeCategories" :key="key">
                        <h4 class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                            {{ category.label }}
                        </h4>
                        <div class="space-y-1">
                            <div
                                v-for="node in category.nodes"
                                :key="node.type"
                                draggable="true"
                                @dragstart="onDragStart($event, node.type, key)"
                                class="flex items-center gap-2 p-2 rounded-md cursor-move hover:bg-gray-50 border border-gray-200 transition-colors"
                            >
                                <div :class="`w-8 h-8 flex items-center justify-center rounded bg-${category.color}-100`">
                                    <svg class="w-4 h-4" :class="`text-${category.color}-600`" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="node.icon" />
                                    </svg>
                                </div>
                                <span class="text-sm text-gray-700">{{ node.label }}</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Canvas -->
            <div class="flex-1 flex flex-col bg-gray-50">
                <!-- Toolbar -->
                <div class="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between">
                    <div class="flex items-center gap-4">
                        <Link :href="route('brands.automations.index', brand.id)" class="text-gray-600 hover:text-gray-900">
                            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                            </svg>
                        </Link>
                        <h2 class="text-lg font-semibold text-gray-900">
                            {{ automation?.name || 'New Automation' }}
                        </h2>
                        <span v-if="automation?.status" :class="[
                            'px-2 py-1 text-xs font-medium rounded-full',
                            automation.status === 'active' ? 'bg-green-100 text-green-800' :
                            automation.status === 'paused' ? 'bg-yellow-100 text-yellow-800' :
                            automation.status === 'draft' ? 'bg-gray-100 text-gray-800' :
                            'bg-blue-100 text-blue-800'
                        ]">
                            {{ automation.status }}
                        </span>
                    </div>

                    <div class="flex items-center gap-2">
                        <button
                            v-if="!nodeLibraryOpen"
                            @click="nodeLibraryOpen = true"
                            class="px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                        >
                            Show Library
                        </button>
                        <button
                            @click="saveWorkflow"
                            :disabled="saving"
                            class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
                        >
                            {{ saving ? 'Saving...' : 'Save Draft' }}
                        </button>
                        <button
                            v-if="automation?.id && automation.status === 'draft'"
                            @click="publishWorkflow"
                            :disabled="publishing"
                            class="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700 disabled:opacity-50"
                        >
                            {{ publishing ? 'Publishing...' : 'Publish' }}
                        </button>
                    </div>
                </div>

                <!-- Vue Flow Canvas -->
                <div class="flex-1 relative">
                    <VueFlow
                        v-model:nodes="nodes"
                        v-model:edges="edges"
                        @drop="onDrop"
                        @dragover="onDragOver"
                        @node-click="onNodeClick"
                        class="bg-gray-50"
                    >
                        <Background pattern-color="#e5e7eb" :gap="16" />
                        <Controls />
                        
                        <Panel position="top-right" class="bg-white rounded-lg shadow-lg p-3 space-y-2">
                            <div class="text-xs text-gray-500">
                                <div>Nodes: {{ nodes.length }}</div>
                                <div>Connections: {{ edges.length }}</div>
                            </div>
                        </Panel>
                    </VueFlow>
                </div>
            </div>

            <!-- Node Configuration Sidebar -->
            <div v-if="showNodeConfig && selectedNode" class="w-80 bg-white border-l border-gray-200 overflow-y-auto flex-shrink-0">
                <div class="sticky top-0 bg-white border-b border-gray-200 p-4">
                    <div class="flex items-center justify-between mb-2">
                        <h3 class="text-sm font-semibold text-gray-900">Configure Node</h3>
                        <button @click="showNodeConfig = false" class="text-gray-400 hover:text-gray-500">
                            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                    <p class="text-sm text-gray-500">{{ selectedNode.data.label }}</p>
                </div>

                <div class="p-4 space-y-4">
                    <!-- Send Email Config -->
                    <template v-if="selectedNode.data.nodeType === 'send_email'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Subject</label>
                            <input v-model="nodeConfig.subject" type="text" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">From Name</label>
                            <input v-model="nodeConfig.from_name" type="text" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                    </template>

                    <!-- Wait Time Config -->
                    <template v-if="selectedNode.data.nodeType === 'wait_time'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Duration</label>
                            <input v-model.number="nodeConfig.duration" type="number" min="1" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Unit</label>
                            <select v-model="nodeConfig.unit" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="minutes">Minutes</option>
                                <option value="hours">Hours</option>
                                <option value="days">Days</option>
                                <option value="weeks">Weeks</option>
                            </select>
                        </div>
                    </template>

                    <!-- If/Else Config -->
                    <template v-if="selectedNode.data.nodeType === 'if_else'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Field</label>
                            <input v-model="nodeConfig.field" type="text" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Operator</label>
                            <select v-model="nodeConfig.operator" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="equals">Equals</option>
                                <option value="not_equals">Not Equals</option>
                                <option value="contains">Contains</option>
                                <option value="greater_than">Greater Than</option>
                                <option value="less_than">Less Than</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Value</label>
                            <input v-model="nodeConfig.value" type="text" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                    </template>

                    <!-- A/B Split Config -->
                    <template v-if="selectedNode.data.nodeType === 'ab_split'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Split Percentage (Path A)</label>
                            <input v-model.number="nodeConfig.split_percentage" type="number" min="0" max="100" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                            <p class="text-xs text-gray-500 mt-1">Path B gets {{ 100 - nodeConfig.split_percentage }}%</p>
                        </div>
                    </template>

                    <!-- Webhook Config -->
                    <template v-if="selectedNode.data.nodeType === 'call_webhook'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">URL</label>
                            <input v-model="nodeConfig.url" type="url" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Method</label>
                            <select v-model="nodeConfig.method" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="GET">GET</option>
                                <option value="POST">POST</option>
                                <option value="PUT">PUT</option>
                                <option value="DELETE">DELETE</option>
                            </select>
                        </div>
                    </template>

                    <!-- Save/Delete Buttons -->
                    <div class="flex gap-2 pt-4 border-t border-gray-200">
                        <button
                            @click="saveNodeConfig"
                            class="flex-1 px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-md hover:bg-blue-700"
                        >
                            Save
                        </button>
                        <button
                            @click="deleteNode"
                            class="px-4 py-2 text-sm font-medium text-red-600 bg-white border border-red-300 rounded-md hover:bg-red-50"
                        >
                            Delete
                        </button>
                    </div>
                </div>
            </div>
        </div>
    </BrandLayout>
</template>
