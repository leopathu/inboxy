<script setup>
import { ref } from 'vue';
import { Head, Link, router, useForm } from '@inertiajs/vue3';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout.vue';

const props = defineProps({
    suppressions: Object,
});

const showAddModal = ref(false);
const showImportModal = ref(false);
const deletingId = ref(null);

const form = useForm({
    type: 'email',
    value: '',
    reason: 'manual',
    notes: '',
});

const importForm = useForm({
    file: null,
    reason: 'manual',
});

const addSuppression = () => {
    form.post(route('suppression-list.store'), {
        preserveScroll: true,
        onSuccess: () => {
            form.reset();
            showAddModal.value = false;
        },
    });
};

const handleFileChange = (event) => {
    importForm.file = event.target.files[0];
};

const importSuppressions = () => {
    importForm.post(route('suppression-list.bulk-import'), {
        preserveScroll: true,
        onSuccess: () => {
            importForm.reset();
            showImportModal.value = false;
        },
    });
};

const deleteSuppression = (id) => {
    if (confirm('Are you sure you want to remove this suppression?')) {
        router.delete(route('suppression-list.destroy', id), {
            preserveScroll: true,
        });
    }
};

const exportList = () => {
    window.location.href = route('suppression-list.export');
};

const getBadgeColor = (reason) => {
    const colors = {
        bounce: 'bg-red-100 text-red-800',
        spam: 'bg-orange-100 text-orange-800',
        unsubscribe: 'bg-yellow-100 text-yellow-800',
        manual: 'bg-blue-100 text-blue-800',
        complaint: 'bg-purple-100 text-purple-800',
    };
    return colors[reason] || 'bg-gray-100 text-gray-800';
};
</script>

<template>
    <Head title="Suppression List" />

    <AuthenticatedLayout>
        <div class="py-6">
            <div class="px-4 sm:px-6 lg:px-8">
                <!-- Header -->
                <div class="mb-6 flex items-center justify-between">
                    <div>
                        <h1 class="text-2xl font-semibold text-gray-900">Suppression List</h1>
                        <p class="mt-1 text-sm text-gray-600">
                            Global list of emails and domains that should not receive messages
                        </p>
                    </div>
                    <div class="flex gap-2">
                        <button
                            @click="exportList"
                            class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                        >
                            <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                            </svg>
                            Export
                        </button>
                        <button
                            @click="showImportModal = true"
                            class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                        >
                            <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                            </svg>
                            Import
                        </button>
                        <button
                            @click="showAddModal = true"
                            class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
                        >
                            <svg class="-ml-1 mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                            </svg>
                            Add Suppression
                        </button>
                    </div>
                </div>

                <!-- Stats -->
                <div class="mb-6 grid grid-cols-6 gap-5">
                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Total Suppressions</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-gray-900">{{ suppressions.total }}</dd>
                    </div>
                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Bounces</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-red-600">
                            {{ suppressions.data.filter(s => s.reason === 'bounce').length }}
                        </dd>
                    </div>
                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Spam Reports</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-orange-600">
                            {{ suppressions.data.filter(s => s.reason === 'spam').length }}
                        </dd>
                    </div>
                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Unsubscribes</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-yellow-600">
                            {{ suppressions.data.filter(s => s.reason === 'unsubscribe').length }}
                        </dd>
                    </div>
                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Manual</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-blue-600">
                            {{ suppressions.data.filter(s => s.reason === 'manual').length }}
                        </dd>
                    </div>
                    <div class="overflow-hidden rounded-lg bg-white px-4 py-5 shadow sm:p-6">
                        <dt class="truncate text-sm font-medium text-gray-500">Complaints</dt>
                        <dd class="mt-1 text-3xl font-semibold tracking-tight text-purple-600">
                            {{ suppressions.data.filter(s => s.reason === 'complaint').length }}
                        </dd>
                    </div>
                </div>

                <!-- Table -->
                <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                    <div v-if="suppressions.data.length === 0" class="text-center py-12">
                        <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M18.364 18.364A9 9 0 005.636 5.636m12.728 12.728A9 9 0 015.636 5.636m12.728 12.728L5.636 5.636" />
                        </svg>
                        <h3 class="mt-2 text-sm font-medium text-gray-900">No suppressions</h3>
                        <p class="mt-1 text-sm text-gray-500">Get started by adding an email or domain to suppress.</p>
                    </div>

                    <div v-else class="overflow-x-auto">
                        <table class="min-w-full divide-y divide-gray-200">
                            <thead class="bg-gray-50">
                                <tr>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Type</th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Value</th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Reason</th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Added By</th>
                                    <th class="px-6 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Date</th>
                                    <th class="px-6 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Actions</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-gray-200 bg-white">
                                <tr v-for="suppression in suppressions.data" :key="suppression.id" class="hover:bg-gray-50">
                                    <td class="px-6 py-4 whitespace-nowrap">
                                        <span :class="[
                                            'px-2 py-1 text-xs font-medium rounded-full',
                                            suppression.type === 'email' ? 'bg-green-100 text-green-800' : 'bg-purple-100 text-purple-800'
                                        ]">
                                            {{ suppression.type }}
                                        </span>
                                    </td>
                                    <td class="px-6 py-4">
                                        <div class="text-sm font-medium text-gray-900">
                                            {{ suppression.type === 'email' ? suppression.email : suppression.domain }}
                                        </div>
                                        <div v-if="suppression.notes" class="text-sm text-gray-500">{{ suppression.notes }}</div>
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap">
                                        <span :class="['px-2 py-1 text-xs font-medium rounded-full', getBadgeColor(suppression.reason)]">
                                            {{ suppression.reason }}
                                        </span>
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        {{ suppression.added_by ? suppression.added_by.name : 'System' }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                        {{ new Date(suppression.suppressed_at).toLocaleDateString() }}
                                    </td>
                                    <td class="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                        <button
                                            @click="deleteSuppression(suppression.id)"
                                            class="text-red-600 hover:text-red-900"
                                        >
                                            Remove
                                        </button>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <!-- Pagination -->
                    <div v-if="suppressions.links.length > 3" class="border-t border-gray-200 bg-white px-4 py-3 sm:px-6">
                        <div class="flex items-center justify-between">
                            <div class="text-sm text-gray-700">
                                Showing {{ suppressions.from }} to {{ suppressions.to }} of {{ suppressions.total }} results
                            </div>
                            <div class="flex gap-2">
                                <Link
                                    v-for="link in suppressions.links"
                                    :key="link.label"
                                    :href="link.url"
                                    :class="[
                                        'px-3 py-2 text-sm rounded-md',
                                        link.active ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50 border border-gray-300',
                                        !link.url && 'opacity-50 cursor-not-allowed'
                                    ]"
                                    :disabled="!link.url"
                                    v-html="link.label"
                                />
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Add Suppression Modal -->
        <div v-if="showAddModal" class="fixed inset-0 z-50 overflow-y-auto" @click.self="showAddModal = false">
            <div class="flex min-h-screen items-center justify-center px-4">
                <div class="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity"></div>
                <div class="relative bg-white rounded-lg max-w-lg w-full p-6">
                    <h3 class="text-lg font-medium text-gray-900 mb-4">Add Suppression</h3>
                    <form @submit.prevent="addSuppression" class="space-y-4">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Type</label>
                            <select v-model="form.type" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="email">Email</option>
                                <option value="domain">Domain</option>
                            </select>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">
                                {{ form.type === 'email' ? 'Email Address' : 'Domain' }}
                            </label>
                            <input
                                v-model="form.value"
                                :type="form.type === 'email' ? 'email' : 'text'"
                                :placeholder="form.type === 'email' ? 'user@example.com' : 'example.com'"
                                class="w-full px-3 py-2 border border-gray-300 rounded-md"
                                required
                            />
                            <div v-if="form.errors.value" class="text-red-600 text-sm mt-1">{{ form.errors.value }}</div>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Reason</label>
                            <select v-model="form.reason" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="manual">Manual</option>
                                <option value="bounce">Bounce</option>
                                <option value="spam">Spam</option>
                                <option value="unsubscribe">Unsubscribe</option>
                                <option value="complaint">Complaint</option>
                            </select>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Notes (optional)</label>
                            <textarea
                                v-model="form.notes"
                                rows="3"
                                class="w-full px-3 py-2 border border-gray-300 rounded-md"
                                placeholder="Add any additional notes..."
                            ></textarea>
                        </div>

                        <div class="flex gap-2 justify-end pt-4">
                            <button
                                type="button"
                                @click="showAddModal = false"
                                class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                :disabled="form.processing"
                                class="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:opacity-50"
                            >
                                {{ form.processing ? 'Adding...' : 'Add Suppression' }}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>

        <!-- Import Modal -->
        <div v-if="showImportModal" class="fixed inset-0 z-50 overflow-y-auto" @click.self="showImportModal = false">
            <div class="flex min-h-screen items-center justify-center px-4">
                <div class="fixed inset-0 bg-gray-500 bg-opacity-75 transition-opacity"></div>
                <div class="relative bg-white rounded-lg max-w-lg w-full p-6">
                    <h3 class="text-lg font-medium text-gray-900 mb-4">Import Suppressions</h3>
                    <form @submit.prevent="importSuppressions" class="space-y-4">
                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">CSV File</label>
                            <input
                                type="file"
                                @change="handleFileChange"
                                accept=".csv,.txt"
                                class="w-full px-3 py-2 border border-gray-300 rounded-md"
                                required
                            />
                            <p class="mt-1 text-sm text-gray-500">
                                Upload a CSV file with one email or domain per line
                            </p>
                        </div>

                        <div>
                            <label class="block text-sm font-medium text-gray-700 mb-1">Reason</label>
                            <select v-model="importForm.reason" class="w-full px-3 py-2 border border-gray-300 rounded-md">
                                <option value="manual">Manual</option>
                                <option value="bounce">Bounce</option>
                                <option value="spam">Spam</option>
                                <option value="unsubscribe">Unsubscribe</option>
                                <option value="complaint">Complaint</option>
                            </select>
                        </div>

                        <div class="flex gap-2 justify-end pt-4">
                            <button
                                type="button"
                                @click="showImportModal = false"
                                class="px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                :disabled="importForm.processing"
                                class="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 disabled:opacity-50"
                            >
                                {{ importForm.processing ? 'Importing...' : 'Import' }}
                            </button>
                        </div>
                    </form>
                </div>
            </div>
        </div>
    </AuthenticatedLayout>
</template>
