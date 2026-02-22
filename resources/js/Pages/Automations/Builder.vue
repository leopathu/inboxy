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
    lists: Array,
    templates: Array,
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
const editingTitle = ref(false);
const automationName = ref(props.automation?.name || 'Untitled Automation');

// Node configuration forms
const nodeConfig = ref({});

// Initialize workflow from props
onMounted(() => {
    if (props.automation?.canvas_data) {
        const savedNodes = props.automation.canvas_data.nodes || [];
        const savedEdges = props.automation.canvas_data.edges || [];
        
        if (savedNodes.length > 0) {
            addNodes(savedNodes);
        }
        if (savedEdges.length > 0) {
            addEdges(savedEdges);
        }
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
        // Triggers
        subscriber_added: { list_id: null, segment_filter: '', tag_filter: [] },
        email_opened: { campaign_id: null, timeframe: 'any' },
        email_clicked: { campaign_id: null, link_url: '', timeframe: 'any' },
        tag_added: { tag_name: '' },
        birthday: { days_before: 0, send_time: '09:00' },
        form_submitted: { form_id: null },
        webhook_received: { webhook_url: '' },
        
        // Actions
        send_email: { template_id: null, subject: '', from_name: '', from_email: '', message: '', delay_minutes: 0 },
        send_sms: { message: '', from_number: '' },
        add_tag: { tag_name: '' },
        remove_tag: { tag_name: '' },
        update_field: { field_name: '', value: '', value_type: 'static' },
        move_to_list: { list_id: null, remove_from_current: false, copy_custom_fields: true },
        wait_time: { duration: 1, unit: 'hours' },
        wait_until: { date_field: '', time: '09:00' },
        call_webhook: { url: '', method: 'POST', headers: {}, body: '' },
        
        // Conditions
        if_else: { field: '', operator: 'equals', value: '', field_type: 'subscriber' },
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
            name: automationName.value,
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
                connection_id: edge.id,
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
    <Head :title="`${automationName} - ${brand.name}`" />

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
                        <div class="flex items-center gap-2">
                            <input
                                v-if="editingTitle"
                                v-model="automationName"
                                @blur="editingTitle = false"
                                @keyup.enter="editingTitle = false"
                                type="text"
                                class="text-lg font-semibold text-gray-900 border-b-2 border-blue-500 focus:outline-none bg-transparent"
                                autofocus
                            />
                            <h2 
                                v-else
                                @click="editingTitle = true"
                                class="text-lg font-semibold text-gray-900 cursor-pointer hover:text-blue-600"
                                title="Click to edit"
                            >
                                {{ automationName }}
                            </h2>
                            <button
                                v-if="!editingTitle"
                                @click="editingTitle = true"
                                class="text-gray-400 hover:text-gray-600"
                                title="Edit name"
                            >
                                <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                </svg>
                            </button>
                        </div>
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
                    <!-- TRIGGERS -->
                    
                    <!-- Subscriber Added Trigger -->
                    <template v-if="selectedNode.data.nodeType === 'subscriber_added'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">List *</label>
                            <select v-model="nodeConfig.list_id" class="w-full px-3 py-2 border border-gray-300 rounded-md" required>
                                <option :value="null">Select a list</option>
                                <option v-for="list in lists" :key="list.id" :value="list.id">{{ list.name }}</option>
                            </select>
                            <p class="text-xs text-gray-500 mt-1">Trigger when subscriber is added to this list</p>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Segment Filter (Optional)</label>
                            <input v-model="nodeConfig.segment_filter" type="text" placeholder="e.g., status:active" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                            <p class="text-xs text-gray-500 mt-1">Additional filter criteria for subscribers</p>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Required Tags (Optional)</label>
                            <input v-model="nodeConfig.tag_filter" type="text" placeholder="tag1, tag2" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                            <p class="text-xs text-gray-500 mt-1">Comma-separated tags subscriber must have</p>
                        </div>
                    </template>

                    <!-- Email Opened Trigger -->
                    <template v-if="selectedNode.data.nodeType === 'email_opened'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Campaign (Optional)</label>
                            <select v-model="nodeConfig.campaign_id" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option :value="null">Any campaign</option>
                                <option v-for="template in templates" :key="template.id" :value="template.id">{{ template.subject_line }}</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Timeframe</label>
                            <select v-model="nodeConfig.timeframe" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="any">Any time</option>
                                <option value="last_hour">Last hour</option>
                                <option value="last_day">Last 24 hours</option>
                                <option value="last_week">Last 7 days</option>
                            </select>
                        </div>
                    </template>

                    <!-- Email Clicked Trigger -->
                    <template v-if="selectedNode.data.nodeType === 'email_clicked'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Campaign (Optional)</label>
                            <select v-model="nodeConfig.campaign_id" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option :value="null">Any campaign</option>
                                <option v-for="template in templates" :key="template.id" :value="template.id">{{ template.subject_line }}</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Link URL (Optional)</label>
                            <input v-model="nodeConfig.link_url" type="url" placeholder="https://example.com" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                            <p class="text-xs text-gray-500 mt-1">Filter by specific link clicked</p>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Timeframe</label>
                            <select v-model="nodeConfig.timeframe" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="any">Any time</option>
                                <option value="last_hour">Last hour</option>
                                <option value="last_day">Last 24 hours</option>
                                <option value="last_week">Last 7 days</option>
                            </select>
                        </div>
                    </template>

                    <!-- Tag Added Trigger -->
                    <template v-if="selectedNode.data.nodeType === 'tag_added'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Tag Name *</label>
                            <input v-model="nodeConfig.tag_name" type="text" placeholder="e.g., VIP" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                            <p class="text-xs text-gray-500 mt-1">Trigger when this tag is added to a subscriber</p>
                        </div>
                    </template>

                    <!-- Birthday Trigger -->
                    <template v-if="selectedNode.data.nodeType === 'birthday'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Days Before Birthday</label>
                            <input v-model.number="nodeConfig.days_before" type="number" min="0" max="30" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                            <p class="text-xs text-gray-500 mt-1">0 = on birthday, 1 = day before, etc.</p>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Send Time</label>
                            <input v-model="nodeConfig.send_time" type="time" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                    </template>

                    <!-- Webhook Received Trigger -->
                    <template v-if="selectedNode.data.nodeType === 'webhook_received'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Webhook URL</label>
                            <input v-model="nodeConfig.webhook_url" type="text" readonly class="w-full px-3 py-2 border border-gray-300 rounded-md bg-gray-50" />
                            <p class="text-xs text-gray-500 mt-1">This URL will be generated when you save</p>
                        </div>
                    </template>

                    <!-- ACTIONS -->

                    <!-- Send Email Action -->
                    <template v-if="selectedNode.data.nodeType === 'send_email'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Email Template</label>
                            <select v-model="nodeConfig.template_id" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option :value="null">Create new email</option>
                                <option v-for="template in templates" :key="template.id" :value="template.id">{{ template.subject_line }}</option>
                            </select>
                        </div>
                        <template v-if="nodeConfig.template_id">
                            <div class="bg-blue-50 border border-blue-200 rounded-md p-3 text-sm text-blue-800">
                                <p class="font-medium">Using template: {{ templates.find(t => t.id === nodeConfig.template_id)?.subject_line }}</p>
                                <p class="text-xs mt-1">You can override settings below</p>
                            </div>
                        </template>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Subject Line *</label>
                            <input v-model="nodeConfig.subject" type="text" placeholder="Email subject" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">From Name *</label>
                            <input v-model="nodeConfig.from_name" type="text" placeholder="Your Name" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">From Email *</label>
                            <input v-model="nodeConfig.from_email" type="email" placeholder="sender@example.com" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div v-if="!nodeConfig.template_id">
                            <label class="block text-sm font-medium text-gray-700 mb-1">Email Content *</label>
                            <textarea v-model="nodeConfig.message" rows="6" placeholder="Email body (HTML supported)" class="w-full px-3 py-2 border border-gray-300 rounded-md font-mono text-sm"></textarea>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Delay (minutes)</label>
                            <input v-model.number="nodeConfig.delay_minutes" type="number" min="0" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                            <p class="text-xs text-gray-500 mt-1">Wait before sending (0 = immediate)</p>
                        </div>
                    </template>

                    <!-- Send SMS Action -->
                    <template v-if="selectedNode.data.nodeType === 'send_sms'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Message *</label>
                            <textarea v-model="nodeConfig.message" rows="4" placeholder="SMS message content" maxlength="160" class="w-full px-3 py-2 border border-gray-300 rounded-md" required></textarea>
                            <p class="text-xs text-gray-500 mt-1">{{ nodeConfig.message?.length || 0 }}/160 characters</p>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">From Number</label>
                            <input v-model="nodeConfig.from_number" type="tel" placeholder="+1234567890" class="w-full px-3 py-2 border border-gray-300 rounded-md" />
                        </div>
                    </template>

                    <!-- Add Tag Action -->
                    <template v-if="selectedNode.data.nodeType === 'add_tag'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Tag Name *</label>
                            <input v-model="nodeConfig.tag_name" type="text" placeholder="e.g., Engaged" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                            <p class="text-xs text-gray-500 mt-1">Tag will be added to the subscriber</p>
                        </div>
                    </template>

                    <!-- Remove Tag Action -->
                    <template v-if="selectedNode.data.nodeType === 'remove_tag'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Tag Name *</label>
                            <input v-model="nodeConfig.tag_name" type="text" placeholder="e.g., Trial" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                            <p class="text-xs text-gray-500 mt-1">Tag will be removed from the subscriber</p>
                        </div>
                    </template>

                    <!-- Update Field Action -->
                    <template v-if="selectedNode.data.nodeType === 'update_field'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Field Name *</label>
                            <input v-model="nodeConfig.field_name" type="text" placeholder="e.g., last_purchase_date" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Value Type</label>
                            <select v-model="nodeConfig.value_type" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="static">Static Value</option>
                                <option value="current_date">Current Date</option>
                                <option value="increment">Increment by 1</option>
                                <option value="decrement">Decrement by 1</option>
                            </select>
                        </div>
                        <div v-if="nodeConfig.value_type === 'static'">
                            <label class="block text-sm font-medium text-gray-700 mb-1">Value *</label>
                            <input v-model="nodeConfig.value" type="text" placeholder="New value" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                    </template>

                    <!-- Move to List Action -->
                    <template v-if="selectedNode.data.nodeType === 'move_to_list'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Target List *</label>
                            <select v-model="nodeConfig.list_id" class="w-full px-3 py-2 border border-gray-300 rounded-md" required>
                                <option :value="null">Select a list</option>
                                <option v-for="list in lists" :key="list.id" :value="list.id">{{ list.name }}</option>
                            </select>
                        </div>
                        <div class="flex items-start gap-2">
                            <input v-model="nodeConfig.remove_from_current" type="checkbox" id="remove_current" class="mt-1" />
                            <label for="remove_current" class="text-sm text-gray-700">
                                Remove from current list (move instead of copy)
                            </label>
                        </div>
                        <div class="flex items-start gap-2">
                            <input v-model="nodeConfig.copy_custom_fields" type="checkbox" id="copy_fields" class="mt-1" />
                            <label for="copy_fields" class="text-sm text-gray-700">
                                Copy custom fields to new list
                            </label>
                        </div>
                    </template>

                    <!-- Wait Time Action -->
                    <template v-if="selectedNode.data.nodeType === 'wait_time'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Duration *</label>
                            <input v-model.number="nodeConfig.duration" type="number" min="1" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Unit *</label>
                            <select v-model="nodeConfig.unit" class="w-full px-3 py-2 border border-gray-300 rounded-md" required>
                                <option value="minutes">Minutes</option>
                                <option value="hours">Hours</option>
                                <option value="days">Days</option>
                                <option value="weeks">Weeks</option>
                            </select>
                        </div>
                        <div class="bg-gray-50 border border-gray-200 rounded-md p-3 text-sm text-gray-600">
                            Wait for {{ nodeConfig.duration }} {{ nodeConfig.unit }} before continuing
                        </div>
                    </template>

                    <!-- Wait Until Action -->
                    <template v-if="selectedNode.data.nodeType === 'wait_until'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Date Field *</label>
                            <input v-model="nodeConfig.date_field" type="text" placeholder="e.g., subscription_renewal_date" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                            <p class="text-xs text-gray-500 mt-1">Subscriber custom field containing a date</p>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Time *</label>
                            <input v-model="nodeConfig.time" type="time" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                    </template>

                    <!-- Call Webhook Action -->
                    <template v-if="selectedNode.data.nodeType === 'call_webhook'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">URL *</label>
                            <input v-model="nodeConfig.url" type="url" placeholder="https://api.example.com/endpoint" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Method *</label>
                            <select v-model="nodeConfig.method" class="w-full px-3 py-2 border border-gray-300 rounded-md" required>
                                <option value="GET">GET</option>
                                <option value="POST">POST</option>
                                <option value="PUT">PUT</option>
                                <option value="PATCH">PATCH</option>
                                <option value="DELETE">DELETE</option>
                            </select>
                        </div>
                        <div v-if="nodeConfig.method !== 'GET'">
                            <label class="block text-sm font-medium text-gray-700 mb-1">Body (JSON)</label>
                            <textarea v-model="nodeConfig.body" rows="4" placeholder='{"key": "value"}' class="w-full px-3 py-2 border border-gray-300 rounded-md font-mono text-sm"></textarea>
                        </div>
                    </template>

                    <!-- CONDITIONS -->

                    <!-- If/Else Condition -->
                    <template v-if="selectedNode.data.nodeType === 'if_else'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Field Type</label>
                            <select v-model="nodeConfig.field_type" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="subscriber">Subscriber Field</option>
                                <option value="custom">Custom Field</option>
                                <option value="tag">Has Tag</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Field *</label>
                            <input v-model="nodeConfig.field" type="text" placeholder="e.g., email, first_name, status" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Operator *</label>
                            <select v-model="nodeConfig.operator" class="w-full px-3 py-2 border border-gray-300 rounded-md" required>
                                <option value="equals">Equals</option>
                                <option value="not_equals">Not Equals</option>
                                <option value="contains">Contains</option>
                                <option value="not_contains">Not Contains</option>
                                <option value="starts_with">Starts With</option>
                                <option value="ends_with">Ends With</option>
                                <option value="greater_than">Greater Than</option>
                                <option value="less_than">Less Than</option>
                                <option value="is_empty">Is Empty</option>
                                <option value="is_not_empty">Is Not Empty</option>
                            </select>
                        </div>
                        <div v-if="!['is_empty', 'is_not_empty'].includes(nodeConfig.operator)">
                            <label class="block text-sm font-medium text-gray-700 mb-1">Value *</label>
                            <input v-model="nodeConfig.value" type="text" placeholder="Comparison value" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div class="bg-gray-50 border border-gray-200 rounded-md p-3 text-sm text-gray-600">
                            <p class="font-medium">Path A (Yes):</p>
                            <p class="text-xs">Condition is true</p>
                            <p class="font-medium mt-2">Path B (No):</p>
                            <p class="text-xs">Condition is false</p>
                        </div>
                    </template>

                    <!-- A/B Split Condition -->
                    <template v-if="selectedNode.data.nodeType === 'ab_split'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Split Percentage (Path A) *</label>
                            <input v-model.number="nodeConfig.split_percentage" type="number" min="0" max="100" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                            <p class="text-xs text-gray-500 mt-1">Path B gets {{ 100 - (nodeConfig.split_percentage || 0) }}%</p>
                        </div>
                        <div class="bg-gray-50 border border-gray-200 rounded-md p-3 text-sm text-gray-600">
                            <p class="font-medium">Path A: {{ nodeConfig.split_percentage }}%</p>
                            <p class="font-medium">Path B: {{ 100 - (nodeConfig.split_percentage || 0) }}%</p>
                        </div>
                    </template>

                    <!-- Time Condition -->
                    <template v-if="selectedNode.data.nodeType === 'time_condition'">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-2">Days of Week</label>
                            <div class="space-y-2">
                                <label v-for="day in ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']" :key="day" class="flex items-center gap-2">
                                    <input type="checkbox" :value="day.toLowerCase()" v-model="nodeConfig.days" />
                                    <span class="text-sm text-gray-700">{{ day }}</span>
                                </label>
                            </div>
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Time From *</label>
                            <input v-model="nodeConfig.time_from" type="time" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Time To *</label>
                            <input v-model="nodeConfig.time_to" type="time" class="w-full px-3 py-2 border border-gray-300 rounded-md" required />
                        </div>
                        <div class="bg-gray-50 border border-gray-200 rounded-md p-3 text-sm text-gray-600">
                            <p>Continue only if current time matches these conditions</p>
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
