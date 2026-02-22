<script setup>
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link, useForm, usePage } from '@inertiajs/vue3';

const props = defineProps({
    list: Object,
    brand: Object,
    customFields: {
        type: Array,
        default: () => [],
    },
});

const page = usePage();

// Custom Fields Management
const customFieldsForm = useForm({
    fields: props.customFields.map((field, index) => ({
        field_name: field.field_name,
        field_label: field.field_label,
        field_type: field.field_type,
        is_required: field.is_required,
        field_order: index,
    })),
});

const addCustomField = () => {
    customFieldsForm.fields.push({
        field_name: '',
        field_label: '',
        field_type: 'text',
        is_required: false,
        field_order: customFieldsForm.fields.length,
    });
};

const removeCustomField = (index) => {
    customFieldsForm.fields.splice(index, 1);
    // Reorder remaining fields
    customFieldsForm.fields.forEach((field, i) => {
        field.field_order = i;
    });
};

const saveCustomFields = () => {
    customFieldsForm.post(route('brands.lists.custom-fields', { brand: props.brand.id, list: props.list.id }), {
        preserveScroll: true,
        onSuccess: () => {
            // Success handled by Inertia
        },
    });
};

const fieldTypes = [
    { value: 'text', label: 'Text' },
    { value: 'email', label: 'Email' },
    { value: 'number', label: 'Number' },
    { value: 'date', label: 'Date' },
    { value: 'textarea', label: 'Textarea' },
];
</script>

<template>
    <Head :title="`Custom Fields - ${list.name}`" />

    <BrandLayout :brand="brand">
        <div>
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
                            Custom Fields
                        </h2>
                        <p class="mt-1 text-sm text-gray-600">
                            Manage custom fields for {{ list.name }}
                        </p>
                    </div>
                    <div class="flex items-center gap-3">
                        <Link
                            :href="route('brands.lists.subscribers.index', { brand: brand.id, list: list.id })"
                            class="text-sm text-indigo-600 hover:text-indigo-900 font-medium"
                        >
                            View Subscribers →
                        </Link>
                        <Link
                            :href="route('brands.lists.edit', { brand: brand.id, list: list.id })"
                            class="text-sm text-gray-600 hover:text-gray-900"
                        >
                            Back to List Settings
                        </Link>
                    </div>
                </div>
            </div>

            <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                <div class="p-6">
                    <!-- Success Message Display -->
                    <div v-if="page.props.flash?.success" class="mb-6 rounded-md bg-green-50 p-4">
                        <div class="flex">
                            <div class="flex-shrink-0">
                                <svg class="h-5 w-5 text-green-400" viewBox="0 0 20 20" fill="currentColor">
                                    <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd" />
                                </svg>
                            </div>
                            <div class="ml-3">
                                <p class="text-sm font-medium text-green-800">{{ page.props.flash.success }}</p>
                            </div>
                        </div>
                    </div>

                    <!-- Error Message Display -->
                    <div v-if="Object.keys(customFieldsForm.errors).length > 0" class="mb-6 rounded-md bg-red-50 p-4">
                        <div class="flex">
                            <div class="flex-shrink-0">
                                <svg class="h-5 w-5 text-red-400" viewBox="0 0 20 20" fill="currentColor">
                                    <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clip-rule="evenodd" />
                                </svg>
                            </div>
                            <div class="ml-3">
                                <h3 class="text-sm font-medium text-red-800">There were errors with your submission</h3>
                                <div class="mt-2 text-sm text-red-700">
                                    <ul class="list-disc list-inside space-y-1">
                                        <li v-for="(error, key) in customFieldsForm.errors" :key="key">{{ error }}</li>
                                    </ul>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="flex items-center justify-between mb-6">
                        <div>
                            <h3 class="text-lg font-medium text-gray-900">Field Configuration</h3>
                            <p class="mt-1 text-sm text-gray-600">
                                Add custom fields to collect additional information from subscribers
                            </p>
                        </div>
                        <button
                            @click="addCustomField"
                            type="button"
                            class="inline-flex items-center rounded-md bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
                        >
                            <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                            </svg>
                            Add Field
                        </button>
                    </div>

                    <div v-if="customFieldsForm.fields.length === 0" class="text-center py-12 text-gray-500">
                        <svg class="mx-auto h-12 w-12 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                        </svg>
                        <p class="mt-2 text-base font-medium">No custom fields yet</p>
                        <p class="mt-1 text-sm">Add your first field to get started collecting additional subscriber information.</p>
                        <button
                            @click="addCustomField"
                            type="button"
                            class="mt-4 inline-flex items-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500"
                        >
                            <svg class="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                            </svg>
                            Add Your First Field
                        </button>
                    </div>

                    <div v-else class="space-y-4">
                        <div
                            v-for="(field, index) in customFieldsForm.fields"
                            :key="index"
                            class="border border-gray-200 rounded-lg p-4 hover:border-gray-300 transition-colors"
                        >
                            <div class="flex items-start justify-between mb-4">
                                <div class="flex items-center gap-2">
                                    <svg class="w-5 h-5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />
                                    </svg>
                                    <span class="text-sm font-medium text-gray-700">Field {{ index + 1 }}</span>
                                </div>
                                <button
                                    @click="removeCustomField(index)"
                                    type="button"
                                    class="text-red-600 hover:text-red-900 transition-colors"
                                    title="Remove field"
                                >
                                    <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                                    </svg>
                                </button>
                            </div>

                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-1">
                                        Field Name (for database)
                                        <span class="text-red-600">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        v-model="field.field_name"
                                        placeholder="e.g., phone_number"
                                        class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                    />
                                    <p class="mt-1 text-xs text-gray-500">Use lowercase with underscores</p>
                                    <p v-if="customFieldsForm.errors[`fields.${index}.field_name`]" class="mt-1 text-sm text-red-600">
                                        {{ customFieldsForm.errors[`fields.${index}.field_name`] }}
                                    </p>
                                </div>

                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-1">
                                        Field Label (for display)
                                        <span class="text-red-600">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        v-model="field.field_label"
                                        placeholder="e.g., Phone Number"
                                        class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                    />
                                    <p class="mt-1 text-xs text-gray-500">This appears on forms</p>
                                    <p v-if="customFieldsForm.errors[`fields.${index}.field_label`]" class="mt-1 text-sm text-red-600">
                                        {{ customFieldsForm.errors[`fields.${index}.field_label`] }}
                                    </p>
                                </div>

                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-1">
                                        Field Type
                                    </label>
                                    <select
                                        v-model="field.field_type"
                                        class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                    >
                                        <option v-for="type in fieldTypes" :key="type.value" :value="type.value">
                                            {{ type.label }}
                                        </option>
                                    </select>
                                </div>

                                <div class="flex items-center">
                                    <label class="inline-flex items-center mt-6">
                                        <input
                                            type="checkbox"
                                            v-model="field.is_required"
                                            class="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                        />
                                        <span class="ml-2 text-sm text-gray-700">Required field</span>
                                    </label>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div v-if="customFieldsForm.fields.length > 0" class="mt-6 pt-6 border-t border-gray-200 flex items-center justify-between">
                        <p class="text-sm text-gray-600">
                            <strong>{{ customFieldsForm.fields.length }}</strong> custom {{ customFieldsForm.fields.length === 1 ? 'field' : 'fields' }} configured
                        </p>
                        <div class="flex items-center gap-3">
                            <Link
                                :href="route('brands.lists.edit', { brand: brand.id, list: list.id })"
                                class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                            >
                                Cancel
                            </Link>
                            <button
                                @click="saveCustomFields"
                                type="button"
                                :disabled="customFieldsForm.processing"
                                class="inline-flex items-center rounded-md bg-gray-800 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-gray-700 disabled:opacity-50"
                            >
                                <svg v-if="customFieldsForm.processing" class="animate-spin -ml-1 mr-2 h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                                    <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
                                    <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                                </svg>
                                {{ customFieldsForm.processing ? 'Saving...' : 'Save Custom Fields' }}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </BrandLayout>
</template>
