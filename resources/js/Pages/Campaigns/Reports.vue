<template>
    <BrandLayout :brand="brand">
        <Head :title="`Campaign Report - ${campaign.subject_line}`" />

        <div class="py-6">
            <div class="mx-auto px-4 sm:px-6 lg:px-8">
                <!-- Header -->
                <div class="mb-6 flex items-center justify-between">
                    <div>
                        <h1 class="text-2xl font-semibold text-gray-900">Campaign Report</h1>
                        <p class="mt-1 text-sm text-gray-600">{{ campaign.subject_line }}</p>
                    </div>
                    <Link
                        :href="route('brands.campaigns.index', brand.id)"
                        class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                    >
                        <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                        </svg>
                        Back to Campaigns
                    </Link>
                </div>

                <!-- Statistics Boxes -->
                <div class="mb-6 grid grid-cols-6 gap-5">
                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Opened</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-green-600">
                            {{ statistics.opened.toLocaleString() }}
                        </dd>
                        <dd class="mt-1 text-sm text-gray-500">
                            {{ getPercentage(statistics.opened, statistics.sent) }}%
                        </dd>
                    </div>

                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Not Opened</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-gray-600">
                            {{ statistics.not_opened.toLocaleString() }}
                        </dd>
                        <dd class="mt-1 text-sm text-gray-500">
                            {{ getPercentage(statistics.not_opened, statistics.sent) }}%
                        </dd>
                    </div>

                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Clicked</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-blue-600">
                            {{ statistics.clicked.toLocaleString() }}
                        </dd>
                        <dd class="mt-1 text-sm text-gray-500">
                            {{ getPercentage(statistics.clicked, statistics.sent) }}%
                        </dd>
                    </div>

                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Unsubscribed</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-orange-600">
                            {{ statistics.unsubscribed.toLocaleString() }}
                        </dd>
                        <dd class="mt-1 text-sm text-gray-500">
                            {{ getPercentage(statistics.unsubscribed, statistics.sent) }}%
                        </dd>
                    </div>

                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Bounced</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-red-600">
                            {{ statistics.bounced.toLocaleString() }}
                        </dd>
                        <dd class="mt-1 text-sm text-gray-500">
                            {{ getPercentage(statistics.bounced, statistics.sent) }}%
                        </dd>
                    </div>

                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Marked as Spam</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-purple-600">
                            {{ statistics.spam.toLocaleString() }}
                        </dd>
                        <dd class="mt-1 text-sm text-gray-500">
                            {{ getPercentage(statistics.spam, statistics.sent) }}%
                        </dd>
                    </div>
                </div>

                <!-- Charts Row -->
                <div class="mb-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                    <!-- Top 10 Countries Pie Chart -->
                    <div class="overflow-hidden rounded-lg bg-white p-6 shadow">
                        <h3 class="mb-4 text-lg font-medium text-gray-900">Top 10 Countries</h3>
                        <div class="h-80">
                            <Pie :data="pieChartData" :options="pieChartOptions" />
                        </div>
                    </div>

                    <!-- Statistics Bar Chart -->
                    <div class="overflow-hidden rounded-lg bg-white p-6 shadow">
                        <h3 class="mb-4 text-lg font-medium text-gray-900">Campaign Performance</h3>
                        <div class="h-80">
                            <Bar :data="barChartData" :options="barChartOptions" />
                        </div>
                    </div>
                </div>

                <!-- Link Activity -->
                <div v-if="linkActivity.length > 0" class="mb-6 overflow-hidden rounded-lg bg-white shadow">
                    <div class="px-6 py-4 border-b border-gray-200">
                        <h3 class="text-lg font-medium text-gray-900">Link Activity</h3>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        URL
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Total Clicks
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Unique Clicks
                                    </th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="(link, index) in linkActivity" :key="index">
                                    <td class="px-6 py-4 text-sm text-gray-900">
                                        <a :href="link.url" target="_blank" class="text-indigo-600 hover:text-indigo-900 hover:underline">
                                            {{ truncateUrl(link.url) }}
                                        </a>
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ link.total_clicks }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ link.unique_clicks }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Last 10 Opened -->
                <div v-if="lastOpens.length > 0" class="mb-6 overflow-hidden rounded-lg bg-white shadow">
                    <div class="px-6 py-4 border-b border-gray-200">
                        <h3 class="text-lg font-medium text-gray-900">Last 10 Opened</h3>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Email
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Name
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Country
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Date
                                    </th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="open in lastOpens" :key="open.id">
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ open.subscriber.email }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ open.subscriber.first_name }} {{ open.subscriber.last_name }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ open.country || '-' }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        {{ formatDate(open.created_at) }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Last 10 Unsubscribed -->
                <div v-if="lastUnsubscribes.length > 0" class="mb-6 overflow-hidden rounded-lg bg-white shadow">
                    <div class="px-6 py-4 border-b border-gray-200">
                        <h3 class="text-lg font-medium text-gray-900">Last 10 Unsubscribed</h3>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Email
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Name
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Date
                                    </th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="unsub in lastUnsubscribes" :key="unsub.id">
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ unsub.subscriber.email }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ unsub.subscriber.first_name }} {{ unsub.subscriber.last_name }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        {{ formatDate(unsub.created_at) }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Last 10 Bounced -->
                <div v-if="lastBounces.length > 0" class="mb-6 overflow-hidden rounded-lg bg-white shadow">
                    <div class="px-6 py-4 border-b border-gray-200">
                        <h3 class="text-lg font-medium text-gray-900">Last 10 Bounced</h3>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Email
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Name
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Type
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Reason
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Date
                                    </th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="bounce in lastBounces" :key="bounce.id">
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ bounce.subscriber.email }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ bounce.subscriber.first_name }} {{ bounce.subscriber.last_name }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm">
                                        <span :class="['inline-flex rounded-full px-2 text-xs font-semibold leading-5', 
                                            bounce.type === 'hard' ? 'bg-red-100 text-red-800' : 'bg-yellow-100 text-yellow-800']">
                                            {{ bounce.type }}
                                        </span>
                                    </td>
                                    <td class="px-6 py-4 text-sm text-gray-900">
                                        {{ bounce.reason || '-' }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        {{ formatDate(bounce.created_at) }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Last 10 Spam Reports -->
                <div v-if="lastSpam.length > 0" class="mb-6 overflow-hidden rounded-lg bg-white shadow">
                    <div class="px-6 py-4 border-b border-gray-200">
                        <h3 class="text-lg font-medium text-gray-900">Last 10 Spam Reports</h3>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Email
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Name
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Date
                                    </th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="spam in lastSpam" :key="spam.id">
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ spam.subscriber.email }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ spam.subscriber.first_name }} {{ spam.subscriber.last_name }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        {{ formatDate(spam.created_at) }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- All Countries -->
                <div v-if="allCountries.length > 0" class="mb-6 overflow-hidden rounded-lg bg-white shadow">
                    <div class="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
                        <h3 class="text-lg font-medium text-gray-900">All Countries</h3>
                        <button
                            @click="exportCountries"
                            class="inline-flex items-center rounded-md border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                        >
                            <svg class="-ml-0.5 mr-2 h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                            </svg>
                            Export
                        </button>
                    </div>
                    <div class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Country
                                    </th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                        Opens
                                    </th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="country in allCountries" :key="country.country">
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ country.country }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                                        {{ country.opens }}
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
import { computed } from 'vue';
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link } from '@inertiajs/vue3';
import { Chart as ChartJS, ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title } from 'chart.js';
import { Pie, Bar } from 'vue-chartjs';

ChartJS.register(ArcElement, Tooltip, Legend, CategoryScale, LinearScale, BarElement, Title);

const props = defineProps({
    brand: Object,
    campaign: Object,
    statistics: Object,
    topCountries: Array,
    linkActivity: Array,
    lastOpens: Array,
    lastUnsubscribes: Array,
    lastBounces: Array,
    lastSpam: Array,
    allCountries: Array,
});

// Pie Chart Data for Top 10 Countries
const pieChartData = computed(() => ({
    labels: props.topCountries.map(c => c.country || 'Unknown'),
    datasets: [{
        data: props.topCountries.map(c => c.opens),
        backgroundColor: [
            '#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#8b5cf6',
            '#ec4899', '#06b6d4', '#84cc16', '#f97316', '#6366f1'
        ],
    }]
}));

const pieChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: {
            position: 'right',
        }
    }
};

// Bar Chart Data for Statistics
const barChartData = computed(() => ({
    labels: ['Sent', 'Opened', 'Not Opened', 'Clicked', 'Unsubscribed', 'Bounced'],
    datasets: [{
        label: 'Count',
        data: [
            props.statistics.sent,
            props.statistics.opened,
            props.statistics.not_opened,
            props.statistics.clicked,
            props.statistics.unsubscribed,
            props.statistics.bounced,
        ],
        backgroundColor: [
            '#3b82f6', // blue - sent
            '#10b981', // green - opened
            '#6b7280', // gray - not opened
            '#0ea5e9', // sky - clicked
            '#f59e0b', // amber - unsubscribed
            '#ef4444', // red - bounced
        ],
    }]
}));

const barChartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
        legend: {
            display: false,
        }
    },
    scales: {
        y: {
            beginAtZero: true,
        }
    }
};

const getPercentage = (value, total) => {
    if (total === 0) return '0.00';
    return ((value / total) * 100).toFixed(2);
};

const formatDate = (date) => {
    return new Date(date).toLocaleString();
};

const truncateUrl = (url) => {
    if (url.length > 60) {
        return url.substring(0, 60) + '...';
    }
    return url;
};

const exportCountries = () => {
    const csv = [
        ['Country', 'Opens'],
        ...props.allCountries.map(c => [c.country, c.opens])
    ].map(row => row.join(',')).join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `campaign-${props.campaign.id}-countries.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
};
</script>
