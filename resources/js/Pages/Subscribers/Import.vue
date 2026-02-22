<script setup>
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link, useForm } from '@inertiajs/vue3';
import { ref } from 'vue';

const props = defineProps({
    expectedHeaders: Array,
    customFields: Array,
    list: Object,
    brand: Object,
});

const form = useForm({
    csv_file: null,
});

const fileName = ref('');

const handleFileChange = (event) => {
    const file = event.target.files[0];
    if (file) {
        form.csv_file = file;
        fileName.value = file.name;
    }
};

const submit = () => {
    form.post(route('brands.lists.subscribers.process-import', { brand: props.brand.id, list: props.list.id }), {
        onSuccess: () => {
            form.reset();
            fileName.value = '';
        },
    });
};

const downloadSample = () => {
    const headers = props.expectedHeaders;
    const sampleRow = headers.map(header => {
        if (header === 'email') return 'john@example.com';
        if (header === 'first_name') return 'John';
        if (header === 'last_name') return 'Doe';
        return 'Sample Value';
    });
    
    const csvContent = [headers.join(','), sampleRow.join(',')].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sample-import.csv';
    a.click();
    window.URL.revokeObjectURL(url);
};
</script>

<template>
    <Head :title="`Import Subscribers - ${list.name}`" />

    <BrandLayout :brand="brand">
        <div>
            <div class="mb-6">
                <div class="flex items-center justify-between">
                    <div>
                        <h2 class="text-2xl font-semibold text-gray-900">
                            Import Subscribers
                        </h2>
                        <p class="mt-1 text-sm text-gray-600">
                            Bulk import subscribers from CSV file
                        </p>
                    </div>
                    <Link
                        :href="route('brands.lists.subscribers.index', { brand: brand.id, list: list.id })"
                        class="text-sm text-gray-600 hover:text-gray-900"
                    >
                        Back to Subscribers
                    </Link>
                </div>
            </div>

            <!-- Two Column Layout -->
            <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <!-- Left Column: Upload Form -->
                <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                    <form @submit.prevent="submit" class="p-6">
                        <div class="space-y-4">
                            <div>
                                <label class="block text-sm font-medium text-gray-700 mb-2">
                                    Select CSV File
                                </label>
                                <div class="flex items-center justify-center w-full">
                                    <label class="flex flex-col items-center justify-center w-full h-64 border-2 border-gray-300 border-dashed rounded-lg cursor-pointer bg-gray-50 hover:bg-gray-100">
                                        <div class="flex flex-col items-center justify-center pt-5 pb-6">
                                            <svg class="w-10 h-10 mb-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                                            </svg>
                                            <p v-if="!fileName" class="mb-2 text-sm text-gray-500">
                                                <span class="font-semibold">Click to upload</span> or drag and drop
                                            </p>
                                            <p v-else class="mb-2 text-sm text-gray-700 font-semibold">
                                                {{ fileName }}
                                            </p>
                                            <p class="text-xs text-gray-500">CSV or TXT file (MAX. 10MB)</p>
                                        </div>
                                        <input
                                            type="file"
                                            accept=".csv,.txt"
                                            @change="handleFileChange"
                                            class="hidden"
                                        />
                                    </label>
                                </div>
                                <p v-if="form.errors.csv_file" class="mt-2 text-sm text-red-600">
                                    {{ form.errors.csv_file }}
                                </p>
                            </div>
                        </div>

                        <div class="mt-6 flex items-center justify-end space-x-3">
                            <Link
                                :href="route('brands.lists.subscribers.index', { brand: brand.id, list: list.id })"
                                class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                            >
                                Cancel
                            </Link>
                            <button
                                type="submit"
                                :disabled="form.processing || !form.csv_file"
                                class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                            >
                                <svg v-if="form.processing" class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                {{ form.processing ? 'Importing...' : 'Import Subscribers' }}
                            </button>
                        </div>
                    </form>
                </div>

                <!-- Right Column: Instructions and Custom Fields -->
                <div class="space-y-6">
                    <!-- Instructions -->
                    <div class="bg-blue-50 border border-blue-200 rounded-lg p-6">
                        <h3 class="text-lg font-medium text-blue-900 mb-3">CSV Format Instructions</h3>
                        <div class="space-y-2 text-sm text-blue-800">
                            <p><strong>Required columns in exact order:</strong></p>
                            <div class="bg-white rounded border border-blue-200 p-3 font-mono text-xs">
                                {{ expectedHeaders.join(', ') }}
                            </div>
                            <ul class="list-disc list-inside space-y-1 mt-3">
                                <li>First row must contain column headers matching exactly</li>
                                <li>Columns must be in the exact order shown above</li>
                                <li>Email is required, other fields can be empty</li>
                                <li>Duplicate emails in the list will be skipped</li>
                                <li>Maximum file size: 10MB</li>
                            </ul>
                            <button
                                @click="downloadSample"
                                type="button"
                                class="mt-4 inline-flex items-center text-sm text-blue-700 hover:text-blue-900 font-medium"
                            >
                                <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                                </svg>
                                Download Sample CSV
                            </button>
                        </div>
                    </div>

                    <!-- Custom Fields Info -->
                    <div v-if="customFields.length > 0" class="bg-gray-50 border border-gray-200 rounded-lg p-6">
                        <h3 class="text-lg font-medium text-gray-900 mb-3">Custom Fields for this List</h3>
                        <div class="space-y-2">
                            <div v-for="field in customFields" :key="field.id" class="flex items-center text-sm">
                                <span class="font-medium text-gray-700 w-40">{{ field.field_label }}:</span>
                                <span class="text-gray-600">
                                    {{ field.field_type }} 
                                    <span v-if="field.is_required" class="text-red-600">(required)</span>
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </BrandLayout>
</template>
