<script setup>
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link, router } from '@inertiajs/vue3';
import { ref, watch } from 'vue';

const props = defineProps({
    subscribers: Array,
    customFields: Array,
    list: Object,
    brand: Object,
});

const search = ref('');

const filteredSubscribers = ref(props.subscribers);

watch(search, (value) => {
    if (value === '') {
        filteredSubscribers.value = props.subscribers;
    } else {
        filteredSubscribers.value = props.subscribers.filter(subscriber => {
            const searchLower = value.toLowerCase();
            return (
                subscriber.email.toLowerCase().includes(searchLower) ||
                (subscriber.first_name && subscriber.first_name.toLowerCase().includes(searchLower)) ||
                (subscriber.last_name && subscriber.last_name.toLowerCase().includes(searchLower))
            );
        });
    }
});

const deleteSubscriber = (subscriber) => {
    if (confirm(`Are you sure you want to delete ${subscriber.email}?`)) {
        router.delete(route('brands.lists.subscribers.destroy', { 
            brand: props.brand.id, 
            list: props.list.id, 
            subscriber: subscriber.id 
        }));
    }
};
</script>

<template>
    <Head :title="`${list.name} - Subscribers`" />

    <BrandLayout :brand="brand">
        <div>
            <!-- Header -->
            <div class="mb-6">
                <div class="flex items-center justify-between">
                    <div>
                        <div class="flex items-center gap-2 text-sm text-gray-500 mb-2">
                            <Link :href="route('brands.lists.index', brand.id)" class="hover:text-gray-700">
                                Lists
                            </Link>
                            <svg class="h-4 w-4" fill="currentColor" viewBox="0 0 20 20">
                                <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd" />
                            </svg>
                            <span class="font-medium text-gray-900">{{ list.name }}</span>
                        </div>
                        <h2 class="text-2xl font-semibold text-gray-900">
                            Subscribers
                        </h2>
                        <p class="mt-1 text-sm text-gray-600">
                            Manage subscribers for this list
                        </p>
                    </div>
                </div>
            </div>

            <!-- Action Buttons -->
            <div class="mb-6 flex flex-wrap gap-3">
                <Link
                    :href="route('brands.lists.subscribers.create', { brand: brand.id, list: list.id })"
                    class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                >
                    <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                    </svg>
                    Add Subscriber
                </Link>
                
                <Link
                    :href="route('brands.lists.subscribers.import', { brand: brand.id, list: list.id })"
                    class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                >
                    <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                    </svg>
                    Import CSV
                </Link>

                <Link
                    :href="route('brands.lists.custom-fields.index', { brand: brand.id, list: list.id })"
                    class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2"
                >
                    <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                    </svg>
                    Manage Fields
                </Link>
            </div>

            <!-- Search Bar -->
            <div class="mb-4">
                <div class="relative">
                    <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
                        <svg class="h-5 w-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                        </svg>
                    </div>
                    <input
                        v-model="search"
                        type="search"
                        placeholder="Search subscribers..."
                        class="block w-full rounded-md border-gray-300 pl-10 focus:border-indigo-500 focus:ring-indigo-500 sm:text-sm"
                    />
                </div>
            </div>

            <!-- Subscribers Table -->
            <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                <div class="overflow-x-auto">
                    <table class="min-w-full divide-y divide-gray-200">
                        <thead class="bg-gray-50">
                            <tr>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Email
                                </th>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    First Name
                                </th>
                                <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Last Name
                                </th>
                                <th 
                                    v-for="field in customFields" 
                                    :key="field.id"
                                    class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500"
                                >
                                    {{ field.field_label }}
                                </th>
                                <th class="px-6 py-3 text-center text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Status
                                </th>
                                <th class="px-6 py-3 text-center text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Subscribed
                                </th>
                                <th class="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">
                                    Actions
                                </th>
                            </tr>
                        </thead>
                        <tbody class="divide-y divide-gray-200 bg-white">
                            <tr v-if="filteredSubscribers.length === 0">
                                <td :colspan="6 + customFields.length" class="px-6 py-12 text-center">
                                    <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                                    </svg>
                                    <h3 class="mt-2 text-sm font-medium text-gray-900">No subscribers found</h3>
                                    <p class="mt-1 text-sm text-gray-500">Get started by adding a subscriber or importing a CSV.</p>
                                </td>
                            </tr>
                            <tr v-for="subscriber in filteredSubscribers" :key="subscriber.id" class="hover:bg-gray-50">
                                <td class="whitespace-nowrap px-6 py-4">
                                    <div class="text-sm text-gray-900">{{ subscriber.email }}</div>
                                </td>
                                <td class="whitespace-nowrap px-6 py-4">
                                    <div class="text-sm text-gray-900">{{ subscriber.first_name || '-' }}</div>
                                </td>
                                <td class="whitespace-nowrap px-6 py-4">
                                    <div class="text-sm text-gray-900">{{ subscriber.last_name || '-' }}</div>
                                </td>
                                <td 
                                    v-for="field in customFields" 
                                    :key="field.id"
                                    class="whitespace-nowrap px-6 py-4"
                                >
                                    <div class="text-sm text-gray-900">
                                        {{ subscriber.custom_fields?.[field.field_name] || '-' }}
                                    </div>
                                </td>
                                <td class="whitespace-nowrap px-6 py-4 text-center">
                                    <span 
                                        :class="{
                                            'bg-green-100 text-green-800': subscriber.status === 'active',
                                            'bg-yellow-100 text-yellow-800': subscriber.status === 'unsubscribed',
                                            'bg-red-100 text-red-800': subscriber.status === 'bounced'
                                        }"
                                        class="inline-flex rounded-full px-2 text-xs font-semibold leading-5"
                                    >
                                        {{ subscriber.status }}
                                    </span>
                                </td>
                                <td class="whitespace-nowrap px-6 py-4 text-center">
                                    <div class="text-sm text-gray-500">{{ subscriber.subscribed_at }}</div>
                                </td>
                                <td class="whitespace-nowrap px-6 py-4 text-right text-sm font-medium">
                                    <Link
                                        :href="route('brands.lists.subscribers.edit', { brand: brand.id, list: list.id, subscriber: subscriber.id })"
                                        class="text-indigo-600 hover:text-indigo-900 mr-4"
                                    >
                                        Edit
                                    </Link>
                                    <button
                                        @click="deleteSubscriber(subscriber)"
                                        class="text-red-600 hover:text-red-900"
                                    >
                                        Delete
                                    </button>
                                </td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    </BrandLayout>
</template>
