<script setup>
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link, useForm } from '@inertiajs/vue3';

const props = defineProps({
    subscriber: Object,
    customFields: Array,
    list: Object,
    brand: Object,
});

const form = useForm({
    email: props.subscriber.email,
    first_name: props.subscriber.first_name || '',
    last_name: props.subscriber.last_name || '',
    status: props.subscriber.status,
    custom_fields: props.subscriber.custom_fields || {},
});

const submit = () => {
    form.put(route('brands.lists.subscribers.update', { 
        brand: props.brand.id, 
        list: props.list.id, 
        subscriber: props.subscriber.id 
    }));
};
</script>

<template>
    <Head :title="`Edit Subscriber - ${subscriber.email}`" />

    <BrandLayout :brand="brand">
        <div>
            <div class="mb-6">
                <div class="flex items-center justify-between">
                    <div>
                        <h2 class="text-2xl font-semibold text-gray-900">
                            Edit Subscriber
                        </h2>
                        <p class="mt-1 text-sm text-gray-600">
                            Update subscriber information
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

            <form @submit.prevent="submit" class="space-y-6">
                <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                    <div class="p-6">
                        <h3 class="text-lg font-medium text-gray-900 mb-4">Basic Information</h3>
                        
                        <div class="space-y-4">
                            <div>
                                <label for="email" class="block text-sm font-medium text-gray-700 mb-1">
                                    Email <span class="text-red-500">*</span>
                                </label>
                                <input
                                    type="email"
                                    id="email"
                                    v-model="form.email"
                                    required
                                    class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                    :class="{ 'border-red-300': form.errors.email }"
                                />
                                <p v-if="form.errors.email" class="mt-1 text-sm text-red-600">{{ form.errors.email }}</p>
                            </div>

                            <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label for="first_name" class="block text-sm font-medium text-gray-700 mb-1">
                                        First Name
                                    </label>
                                    <input
                                        type="text"
                                        id="first_name"
                                        v-model="form.first_name"
                                        class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                    />
                                </div>

                                <div>
                                    <label for="last_name" class="block text-sm font-medium text-gray-700 mb-1">
                                        Last Name
                                    </label>
                                    <input
                                        type="text"
                                        id="last_name"
                                        v-model="form.last_name"
                                        class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                    />
                                </div>
                            </div>

                            <div>
                                <label for="status" class="block text-sm font-medium text-gray-700 mb-1">
                                    Status <span class="text-red-500">*</span>
                                </label>
                                <select
                                    id="status"
                                    v-model="form.status"
                                    required
                                    class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                >
                                    <option value="active">Active</option>
                                    <option value="unsubscribed">Unsubscribed</option>
                                    <option value="bounced">Bounced</option>
                                </select>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Custom Fields -->
                <div v-if="customFields.length > 0" class="bg-white overflow-hidden shadow-sm sm:rounded-lg">
                    <div class="p-6">
                        <h3 class="text-lg font-medium text-gray-900 mb-4">Custom Fields</h3>
                        
                        <div class="space-y-4">
                            <div v-for="field in customFields" :key="field.id">
                                <label :for="field.field_name" class="block text-sm font-medium text-gray-700 mb-1">
                                    {{ field.field_label }}
                                    <span v-if="field.is_required" class="text-red-500">*</span>
                                </label>
                                
                                <textarea
                                    v-if="field.field_type === 'textarea'"
                                    :id="field.field_name"
                                    v-model="form.custom_fields[field.field_name]"
                                    :required="field.is_required"
                                    rows="3"
                                    class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                ></textarea>
                                
                                <input
                                    v-else
                                    :type="field.field_type"
                                    :id="field.field_name"
                                    v-model="form.custom_fields[field.field_name]"
                                    :required="field.is_required"
                                    class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                />
                                
                                <p v-if="form.errors['custom_fields.' + field.field_name]" class="mt-1 text-sm text-red-600">
                                    {{ form.errors['custom_fields.' + field.field_name] }}
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Submit Button -->
                <div class="flex items-center justify-end space-x-3">
                    <Link
                        :href="route('brands.lists.subscribers.index', { brand: brand.id, list: list.id })"
                        class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                    >
                        Cancel
                    </Link>
                    <button
                        type="submit"
                        :disabled="form.processing"
                        class="inline-flex items-center rounded-md border border-transparent bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                    >
                        Save Changes
                    </button>
                </div>
            </form>
        </div>
    </BrandLayout>
</template>
