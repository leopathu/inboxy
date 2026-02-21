<script setup>
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link, router } from '@inertiajs/vue3';
import { ref, onMounted, onUnmounted } from 'vue';

const props = defineProps({
    campaigns: Array,
    brand: Object,
});

const localCampaigns = ref([...props.campaigns]);

const getStatusColor = (status) => {
    const colors = {
        draft: 'bg-gray-100 text-gray-800',
        scheduled: 'bg-blue-100 text-blue-800',
        sending: 'bg-yellow-100 text-yellow-800',
        sent: 'bg-green-100 text-green-800',
        paused: 'bg-orange-100 text-orange-800',
        cancelled: 'bg-red-100 text-red-800',
    };
    return colors[status] || colors.draft;
};

const formatDate = (date) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const deleteCampaign = (campaign) => {
    if (confirm(`Are you sure you want to delete "${campaign.subject_line}"?`)) {
        router.delete(route('brands.campaigns.destroy', { 
            brand: props.brand.id, 
            campaign: campaign.id 
        }));
    }
};

// Real-time stats updates
let echoChannel = null;

onMounted(() => {
    if (window.Echo) {
        echoChannel = window.Echo.private(`brand.${props.brand.id}`)
            .listen('.campaign.stats.updated', (e) => {
                // Update the campaign in the local list
                const index = localCampaigns.value.findIndex(c => c.id === e.campaign.id);
                if (index !== -1) {
                    localCampaigns.value[index] = {
                        ...localCampaigns.value[index],
                        status: e.campaign.status,
                        total_sent: e.campaign.total_sent,
                        total_opens: e.campaign.total_opens,
                        total_clicks: e.campaign.total_clicks,
                        sent_at: e.campaign.sent_at,
                    };
                }
            });
    }
});

onUnmounted(() => {
    if (echoChannel) {
        echoChannel.stopListening('.campaign.stats.updated');
        window.Echo.leave(`brand.${props.brand.id}`);
    }
});
</script>

<template>
    <Head title="Campaigns" />

    <BrandLayout :brand="brand">
        <div>
            <!-- Header -->
            <div class="mb-6">
                <div class="flex items-center justify-between">
                    <div>
                        <h2 class="text-2xl font-semibold text-gray-900">
                            Email Campaigns
                        </h2>
                        <p class="mt-1 text-sm text-gray-600">
                            Create and manage your email marketing campaigns
                        </p>
                    </div>
                    <Link
                        :href="route('brands.campaigns.create', brand.id)"
                        class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
                    >
                        <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                        </svg>
                        Create Campaign
                    </Link>
                </div>
            </div>

            <!-- Campaigns Table -->
            <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                <div v-if="campaigns.length === 0" class="text-center py-12">
                    <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                    <h3 class="mt-2 text-sm font-medium text-gray-900">No campaigns</h3>
                    <p class="mt-1 text-sm text-gray-500">Get started by creating a new email campaign.</p>
                    <div class="mt-6">
                        <Link
                            :href="route('brands.campaigns.create', brand.id)"
                            class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
                        >
                            <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                            </svg>
                            Create Campaign
                        </Link>
                    </div>
                </div>

                <div v-else class="overflow-x-auto">
                    <table class="min-w-full divide-y divide-gray-200">
                        <thead class="bg-gray-50">
                            <tr>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Subject
                                </th>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Status
                                </th>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Recipients
                                </th>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Stats
                                </th>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Scheduled/Sent
                                </th>
                                <th class="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-gray-200 bg-white">
                            <tr v-for="campaign in localCampaigns" :key="campaign.id" class="hover:bg-gray-50">
                                <td class="px-6 py-4">
                                    <Link 
                                        :href="route('brands.campaigns.reports', { brand: brand.id, campaign: campaign.id })"
                                        class="text-sm font-medium text-indigo-600 hover:text-indigo-900 hover:underline"
                                    >
                                        {{ campaign.subject_line }}
                                    </Link>
                                    <div class="text-sm text-gray-500">
                                        From: {{ campaign.from_name }}
                                    </div>
                                </td>
                                <td class="px-6 py-4 whitespace-nowrap">
                                    <span :class="['inline-flex rounded-full px-2 text-xs font-semibold leading-5', getStatusColor(campaign.status)]">
                                        {{ campaign.status.charAt(0).toUpperCase() + campaign.status.slice(1) }}
                                    </span>
                                </td>
                                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                    {{ campaign.total_recipients.toLocaleString() }}
                                </td>
                                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    <div class="flex flex-col gap-1">
                                        <div>Sent: {{ campaign.total_sent.toLocaleString() }}</div>
                                        <div>Opens: {{ campaign.total_opens.toLocaleString() }}</div>
                                        <div>Clicks: {{ campaign.total_clicks.toLocaleString() }}</div>
                                    </div>
                                </td>
                                <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                    <div v-if="campaign.sent_at">
                                        {{ formatDate(campaign.sent_at) }}
                                    </div>
                                    <div v-else-if="campaign.scheduled_at">
                                        {{ formatDate(campaign.scheduled_at) }}
                                    </div>
                                    <div v-else>-</div>
                                </td>
                                <td class="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                    <div class="flex items-center justify-end gap-3">
                                        <Link
                                            :href="route('brands.campaigns.edit', { brand: brand.id, campaign: campaign.id })"
                                            class="text-indigo-600 hover:text-indigo-900"
                                        >
                                            Edit
                                        </Link>
                                        <button
                                            @click="deleteCampaign(campaign)"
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
    </BrandLayout>
</template>
