<template>
    <BrandLayout :brand="brand">
        <Head title="Automations" />

        <div class="py-6">
            <div class="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <!-- Header -->
                <div class="mb-6 flex items-center justify-between">
                    <div>
                        <h1 class="text-2xl font-semibold text-gray-900">Automations</h1>
                        <p class="mt-1 text-sm text-gray-600">
                            Create automated workflows to engage your subscribers
                        </p>
                    </div>
                    <Link
                        :href="route('brands.automations.create', brand.id)"
                        class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
                    >
                        <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                        </svg>
                        Create Automation
                    </Link>
                </div>

                <!-- Automations List -->
                <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                    <div v-if="automations.length === 0" class="text-center py-12">
                        <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                        <h3 class="mt-2 text-sm font-medium text-gray-900">No automations</h3>
                        <p class="mt-1 text-sm text-gray-500">Get started by creating a new automation workflow.</p>
                        <div class="mt-6">
                            <Link
                                :href="route('brands.automations.create', brand.id)"
                                class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
                            >
                                <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                                </svg>
                                Create Automation
                            </Link>
                        </div>
                    </div>

                    <div v-else class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Name
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Status
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Stats
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Version
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Last Updated
                                    </th>
                                    <th class="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Actions
                                    </th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="automation in automations" :key="automation.id" class="hover:bg-gray-50">
                                    <td class="px-6 py-4">
                                        <div class="text-sm font-medium text-gray-900">
                                            {{ automation.name }}
                                        </div>
                                        <div v-if="automation.description" class="text-sm text-gray-500">
                                            {{ automation.description }}
                                        </div>
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap">
                                        <span :class="['inline-flex rounded-full px-2 text-xs font-semibold leading-5', getStatusColor(automation.status)]">
                                            {{ getStatusLabel(automation.status) }}
                                        </span>
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        <div class="flex flex-col gap-1">
                                            <div>Entered: {{ automation.total_entered }}</div>
                                            <div>Active: {{ automation.total_active }}</div>
                                            <div>Completed: {{ automation.total_completed }}</div>
                                        </div>
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        v{{ automation.version }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        {{ formatDate(automation.updated_at) }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                        <div class="flex items-center justify-end gap-3">
                                            <button
                                                v-if="automation.status === 'active'"
                                                @click="pauseAutomation(automation)"
                                                class="text-yellow-600 hover:text-yellow-900"
                                            >
                                                Pause
                                            </button>
                                            <button
                                                v-if="automation.status === 'paused'"
                                                @click="resumeAutomation(automation)"
                                                class="text-green-600 hover:text-green-900"
                                            >
                                                Resume
                                            </button>
                                            <Link
                                                :href="route('brands.automations.edit', { brand: brand.id, automation: automation.id })"
                                                class="text-indigo-600 hover:text-indigo-900"
                                            >
                                                Edit
                                            </Link>
                                            <button
                                                @click="deleteAutomation(automation)"
                                                class="text-red-600 hover:text-red-900"
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    </BrandLayout>
</template>

<script setup>
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link, router } from '@inertiajs/vue3';

const props = defineProps({
    brand: Object,
    automations: Array,
});

const getStatusColor = (status) => {
    const colors = {
        draft: 'bg-gray-100 text-gray-800',
        active: 'bg-green-100 text-green-800',
        paused: 'bg-yellow-100 text-yellow-800',
        archived: 'bg-gray-100 text-gray-600',
    };
    return colors[status] || 'bg-gray-100 text-gray-800';
};

const getStatusLabel = (status) => {
    return status.charAt(0).toUpperCase() + status.slice(1);
};

const formatDate = (date) => {
    return new Date(date).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
    });
};

const pauseAutomation = (automation) => {
    if (!confirm('Are you sure you want to pause this automation?')) {
        return;
    }

    router.post(
        route('brands.automations.pause', { brand: props.brand.id, automation: automation.id }),
        {},
        {
            onSuccess: () => {
                automation.status = 'paused';
            },
        }
    );
};

const resumeAutomation = (automation) => {
    router.post(
        route('brands.automations.resume', { brand: props.brand.id, automation: automation.id }),
        {},
        {
            onSuccess: () => {
                automation.status = 'active';
            },
        }
    );
};

const deleteAutomation = (automation) => {
    if (!confirm(`Are you sure you want to delete "${automation.name}"? This action cannot be undone.`)) {
        return;
    }

    router.delete(
        route('brands.automations.destroy', { brand: props.brand.id, automation: automation.id })
    );
};
</script>
