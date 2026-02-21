<script setup>
import BrandLayout from '@/Layouts/BrandLayout.vue';
import { Head, Link, useForm, router } from '@inertiajs/vue3';
import { ref, computed, watch } from 'vue';
import { Ckeditor as CKEditor } from '@ckeditor/ckeditor5-vue';
import ClassicEditor from '@ckeditor/ckeditor5-build-classic';

const props = defineProps({
    brand: Object,
    lists: Array,
    campaign: {
        type: Object,
        default: null,
    },
});

const editor = ClassicEditor;
const editorConfig = {
    toolbar: {
        items: [
            'heading',
            '|',
            'bold',
            'italic',
            'link',
            'bulletedList',
            'numberedList',
            '|',
            'outdent',
            'indent',
            '|',
            'imageUpload',
            'blockQuote',
            'insertTable',
            'mediaEmbed',
            'undo',
            'redo',
            '|',
            'sourceEditing'
        ]
    },
    height: '600px'
};

const currentStep = ref(1);
const isEdit = computed(() => props.campaign !== null);

const form = useForm({
    subject_line: props.campaign?.subject_line || '',
    from_name: props.campaign?.from_name || props.brand.from_name || '',
    from_email: props.campaign?.from_email || props.brand.from_email || '',
    reply_to_email: props.campaign?.reply_to_email || props.brand.from_email || '',
    query_string: props.campaign?.query_string || props.brand.default_url_query_string || '',
    attachments: props.campaign?.attachments || [],
    track_opens: props.campaign?.track_opens ?? props.brand.track_opens ?? true,
    track_clicks: props.campaign?.track_clicks ?? props.brand.track_clicks ?? true,
    save_as_template: props.campaign?.save_as_template || false,
    message: props.campaign?.message || '',
    recipient_lists: props.campaign?.recipient_lists || [],
    status: 'draft',
    scheduled_at: props.campaign?.scheduled_at || null,
});

// Test email form
const testEmailForm = useForm({
    test_emails: '',
});

const sendingTest = ref(false);

// Calculate total recipients
const totalRecipients = computed(() => {
    if (form.recipient_lists.length === 0) return 0;
    // This would need to be calculated from the backend
    // For now, just return a placeholder
    return form.recipient_lists.length * 100;
});

const scheduleMode = ref(false);

const goToStep = (step) => {
    if (step === 2 && !validateStep1()) {
        return;
    }
    currentStep.value = step;
};

const validateStep1 = () => {
    if (!form.subject_line || !form.from_name || !form.from_email || !form.message) {
        alert('Please fill in all required fields');
        return false;
    }
    return true;
};

const sendTestEmail = async () => {
    if (!testEmailForm.test_emails) {
        alert('Please enter test email addresses');
        return;
    }

    sendingTest.value = true;
    try {
        const response = await fetch(route('brands.campaigns.send-test', {
            brand: props.brand.id,
            campaign: props.campaign?.id || 'new'
        }), {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]').content,
            },
            body: JSON.stringify({
                test_emails: testEmailForm.test_emails,
                ...form.data(),
            }),
        });

        const data = await response.json();
        if (data.success) {
            alert(data.message);
        }
    } catch (error) {
        alert('Failed to send test email');
    } finally {
        sendingTest.value = false;
    }
};

const saveDraft = () => {
    form.status = 'draft';
    submitForm();
};

const sendNow = () => {
    if (!form.recipient_lists.length) {
        alert('Please select at least one recipient list');
        return;
    }
    if (confirm('Are you sure you want to send this campaign now?')) {
        form.status = 'sent';
        submitForm();
    }
};

const scheduleEmail = () => {
    if (!form.recipient_lists.length) {
        alert('Please select at least one recipient list');
        return;
    }
    if (!form.scheduled_at) {
        alert('Please select a schedule date and time');
        return;
    }
    form.status = 'scheduled';
    submitForm();
};

const submitForm = () => {
    if (isEdit.value) {
        form.put(route('brands.campaigns.update', { brand: props.brand.id, campaign: props.campaign.id }));
    } else {
        form.post(route('brands.campaigns.store', props.brand.id));
    }
};

// Personalization tokens
const tokens = {
    unsubscribe: '{unsubscribe_link}',
    firstName: '{first_name}',
    lastName: '{last_name}',
    email: '{email}',
    currentDay: '{current_day}',
    currentMonth: '{current_month}',
    currentYear: '{current_year}',
};

const editorInstance = ref(null);

const insertToken = (token) => {
    // Simply append token to the message
    // CKEditor will handle the insertion automatically via v-model
    if (form.message) {
        form.message += ' ' + token;
    } else {
        form.message = token;
    }
};
</script>

<template>
    <Head :title="isEdit ? 'Edit Campaign' : 'Create Campaign'" />

    <BrandLayout :brand="brand">
        <div>
            <!-- Header -->
            <div class="mb-6">
                <div class="flex items-center justify-between">
                    <div>
                        <h2 class="text-2xl font-semibold text-gray-900">
                            {{ isEdit ? 'Edit Campaign' : 'Create Campaign' }}
                        </h2>
                        <p class="mt-1 text-sm text-gray-600">
                            {{ isEdit ? 'Update your email campaign' : 'Design and send your email campaign' }}
                        </p>
                    </div>
                    <Link
                        :href="route('brands.campaigns.index', brand.id)"
                        class="text-sm text-gray-600 hover:text-gray-900"
                    >
                        Back to Campaigns
                    </Link>
                </div>
            </div>

            <!-- Step Indicator -->
            <div class="mb-8">
                <div class="flex items-center">
                    <button
                        @click="goToStep(1)"
                        :class="[
                            'flex items-center justify-center w-10 h-10 rounded-full text-sm font-medium',
                            currentStep === 1 ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-600'
                        ]"
                    >
                        1
                    </button>
                    <div :class="['flex-1 h-1 mx-2', currentStep === 2 ? 'bg-indigo-600' : 'bg-gray-200']"></div>
                    <button
                        @click="goToStep(2)"
                        :class="[
                            'flex items-center justify-center w-10 h-10 rounded-full text-sm font-medium',
                            currentStep === 2 ? 'bg-indigo-600 text-white' : 'bg-gray-200 text-gray-600'
                        ]"
                    >
                        2
                    </button>
                </div>
                <div class="flex justify-between mt-2">
                    <span :class="['text-sm', currentStep === 1 ? 'text-indigo-600 font-medium' : 'text-gray-600']">
                        Campaign Details
                    </span>
                    <span :class="['text-sm', currentStep === 2 ? 'text-indigo-600 font-medium' : 'text-gray-600']">
                        Recipients & Send
                    </span>
                </div>
            </div>

            <form @submit.prevent="submitForm">
            <div :class="currentStep === 1 ? 'w-full' : 'grid grid-cols-1 lg:grid-cols-3 gap-6'">
                <!-- Main Form Area -->
                <div :class="currentStep === 1 ? 'w-full' : 'lg:col-span-2'">
                    <!-- Step 1: Campaign Details -->
                    <div v-show="currentStep === 1" class="space-y-6">
                        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <!-- Left Column -->
                            <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg p-6">
                                <h3 class="text-lg font-medium text-gray-900 mb-4">Email Settings</h3>
                                
                                <div class="space-y-4">
                                    <div>
                                        <label for="subject_line" class="block text-sm font-medium text-gray-700 mb-1">
                                            Subject Line <span class="text-red-600">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            id="subject_line"
                                            v-model="form.subject_line"
                                            required
                                            class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            placeholder="Enter email subject"
                                        />
                                        <p v-if="form.errors.subject_line" class="mt-1 text-sm text-red-600">
                                            {{ form.errors.subject_line }}
                                        </p>
                                    </div>

                                    <div>
                                        <label for="from_name" class="block text-sm font-medium text-gray-700 mb-1">
                                            From Name <span class="text-red-600">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            id="from_name"
                                            v-model="form.from_name"
                                            required
                                            class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                        />
                                    </div>

                                    <div>
                                        <label for="from_email" class="block text-sm font-medium text-gray-700 mb-1">
                                            From Email <span class="text-red-600">*</span>
                                        </label>
                                        <input
                                            type="email"
                                            id="from_email"
                                            v-model="form.from_email"
                                            required
                                            class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                        />
                                    </div>

                                    <div>
                                        <label for="reply_to_email" class="block text-sm font-medium text-gray-700 mb-1">
                                            Reply To Email
                                        </label>
                                        <input
                                            type="email"
                                            id="reply_to_email"
                                            v-model="form.reply_to_email"
                                            class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                        />
                                    </div>

                                    <div>
                                        <label for="query_string" class="block text-sm font-medium text-gray-700 mb-1">
                                            Query String
                                        </label>
                                        <input
                                            type="text"
                                            id="query_string"
                                            v-model="form.query_string"
                                            class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            placeholder="utm_source=newsletter"
                                        />
                                    </div>

                                    <div class="space-y-2">
                                        <label class="inline-flex items-center">
                                            <input
                                                type="checkbox"
                                                v-model="form.track_opens"
                                                class="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            />
                                            <span class="ml-2 text-sm text-gray-700">Track Opens</span>
                                        </label>

                                        <label class="inline-flex items-center block">
                                            <input
                                                type="checkbox"
                                                v-model="form.track_clicks"
                                                class="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            />
                                            <span class="ml-2 text-sm text-gray-700">Track Clicks</span>
                                        </label>

                                        <label class="inline-flex items-center block">
                                            <input
                                                type="checkbox"
                                                v-model="form.save_as_template"
                                                class="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            />
                                            <span class="ml-2 text-sm text-gray-700">Save as Template</span>
                                        </label>
                                    </div>
                                </div>
                            </div>

                            <!-- Right Column - Message Editor -->
                            <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg p-6">
                                <h3 class="text-lg font-medium text-gray-900 mb-4">Email Message</h3>
                                
                                <div class="space-y-4">
                                    <div>
                                        <label for="message" class="block text-sm font-medium text-gray-700 mb-1">
                                            Message <span class="text-red-600">*</span>
                                        </label>
                                        <CKEditor 
                                            :editor="editor" 
                                            v-model="form.message" 
                                            :config="editorConfig"
                                        />
                                        <p v-if="form.errors.message" class="mt-1 text-sm text-red-600">
                                            {{ form.errors.message }}
                                        </p>
                                    </div>

                                    <!-- Tokens Info -->
                                    <div class="bg-blue-50 border border-blue-200 rounded-lg p-4">
                                        <h4 class="text-sm font-medium text-blue-900 mb-2">Personalization Tokens</h4>
                                        <p class="text-xs text-blue-700 mb-3">Click to insert into message</p>
                                        <div class="grid grid-cols-1 gap-2 text-xs">
                                            <button
                                                type="button"
                                                @click="insertToken(tokens.firstName)"
                                                class="text-left px-2 py-1 bg-white rounded hover:bg-blue-100 text-blue-800"
                                            >
                                                First Name: <code>{{ tokens.firstName }}</code>
                                            </button>
                                            <button
                                                type="button"
                                                @click="insertToken(tokens.lastName)"
                                                class="text-left px-2 py-1 bg-white rounded hover:bg-blue-100 text-blue-800"
                                            >
                                                Last Name: <code>{{ tokens.lastName }}</code>
                                            </button>
                                            <button
                                                type="button"
                                                @click="insertToken(tokens.email)"
                                                class="text-left px-2 py-1 bg-white rounded hover:bg-blue-100 text-blue-800"
                                            >
                                                Email: <code>{{ tokens.email }}</code>
                                            </button>
                                            <button
                                                type="button"
                                                @click="insertToken(tokens.currentDay)"
                                                class="text-left px-2 py-1 bg-white rounded hover:bg-blue-100 text-blue-800"
                                            >
                                                Day: <code>{{ tokens.currentDay }}</code>
                                            </button>
                                            <button
                                                type="button"
                                                @click="insertToken(tokens.currentMonth)"
                                                class="text-left px-2 py-1 bg-white rounded hover:bg-blue-100 text-blue-800"
                                            >
                                                Month: <code>{{ tokens.currentMonth }}</code>
                                            </button>
                                            <button
                                                type="button"
                                                @click="insertToken(tokens.currentYear)"
                                                class="text-left px-2 py-1 bg-white rounded hover:bg-blue-100 text-blue-800"
                                            >
                                                Year: <code>{{ tokens.currentYear }}</code>
                                            </button>
                                            <button
                                                type="button"
                                                @click="insertToken(tokens.unsubscribe)"
                                                class="text-left px-2 py-1 bg-white rounded hover:bg-blue-100 text-blue-800"
                                            >
                                                Unsubscribe: <code>{{ tokens.unsubscribe }}</code>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Action Buttons -->
                        <div class="flex justify-between">
                            <button
                                @click="saveDraft"
                                type="button"
                                :disabled="form.processing"
                                class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50"
                            >
                                Save as Draft
                            </button>
                            <button
                                @click="goToStep(2)"
                                type="button"
                                class="inline-flex items-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
                            >
                                Next: Recipients
                                <svg class="ml-2 -mr-1 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                                </svg>
                            </button>
                        </div>
                    </div>

                    <!-- Step 2: Recipients & Send -->
                    <div v-show="currentStep === 2" class="space-y-6">
                        <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg p-6">
                            <h3 class="text-lg font-medium text-gray-900 mb-4">Test & Send</h3>
                            
                            <div class="space-y-6">
                                <!-- Test Email -->
                                <div class="border-b border-gray-200 pb-6">
                                    <label for="test_emails" class="block text-sm font-medium text-gray-700 mb-1">
                                        Test Email Addresses
                                    </label>
                                    <p class="text-xs text-gray-500 mb-2">Enter email addresses separated by commas</p>
                                    <div class="flex gap-2">
                                        <input
                                            type="text"
                                            id="test_emails"
                                            v-model="testEmailForm.test_emails"
                                            class="flex-1 rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            placeholder="test@example.com, test2@example.com"
                                        />
                                        <button
                                            @click="sendTestEmail"
                                            type="button"
                                            :disabled="sendingTest"
                                            class="inline-flex items-center rounded-md bg-gray-800 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-gray-700 disabled:opacity-50"
                                        >
                                            {{ sendingTest ? 'Sending...' : 'Send Test' }}
                                        </button>
                                    </div>
                                </div>

                                <!-- Recipients -->
                                <div>
                                    <label class="block text-sm font-medium text-gray-700 mb-2">
                                        Recipients <span class="text-red-600">*</span>
                                    </label>
                                    <div class="space-y-2 max-h-60 overflow-y-auto border border-gray-200 rounded-md p-3">
                                        <label
                                            v-for="list in lists"
                                            :key="list.id"
                                            class="flex items-center p-2 hover:bg-gray-50 rounded"
                                        >
                                            <input
                                                type="checkbox"
                                                :value="list.id"
                                                v-model="form.recipient_lists"
                                                class="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            />
                                            <span class="ml-3 text-sm text-gray-700">
                                                {{ list.name }}
                                                <span class="text-gray-500">({{ list.active_count || 0 }} active subscribers)</span>
                                            </span>
                                        </label>
                                    </div>
                                    <p v-if="form.errors.recipient_lists" class="mt-1 text-sm text-red-600">
                                        {{ form.errors.recipient_lists }}
                                    </p>
                                </div>

                                <!-- Total Recipients -->
                                <div class="bg-gray-50 rounded-lg p-4">
                                    <div class="flex items-center justify-between">
                                        <span class="text-sm font-medium text-gray-700">Total Recipients:</span>
                                        <span class="text-2xl font-bold text-indigo-600">{{ totalRecipients.toLocaleString() }}</span>
                                    </div>
                                </div>

                                <!-- Send Options -->
                                <div class="space-y-4">
                                    <div class="flex items-center gap-4">
                                        <button
                                            @click="sendNow"
                                            type="button"
                                            :disabled="form.processing"
                                            class="flex-1 inline-flex justify-center items-center rounded-md bg-green-600 px-4 py-3 text-sm font-medium text-white shadow-sm hover:bg-green-700 disabled:opacity-50"
                                        >
                                            <svg class="mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                                            </svg>
                                            Send Newsletter Now
                                        </button>
                                    </div>

                                    <div class="flex items-center">
                                        <div class="flex-1 border-t border-gray-300"></div>
                                        <span class="px-3 text-sm text-gray-500">OR</span>
                                        <div class="flex-1 border-t border-gray-300"></div>
                                    </div>

                                    <div>
                                        <label class="inline-flex items-center mb-3">
                                            <input
                                                type="checkbox"
                                                v-model="scheduleMode"
                                                class="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                            />
                                            <span class="ml-2 text-sm font-medium text-gray-700">Schedule this campaign</span>
                                        </label>

                                        <div v-if="scheduleMode" class="space-y-3">
                                            <div>
                                                <label for="scheduled_at" class="block text-sm font-medium text-gray-700 mb-1">
                                                    Schedule Date & Time
                                                </label>
                                                <input
                                                    type="datetime-local"
                                                    id="scheduled_at"
                                                    v-model="form.scheduled_at"
                                                    class="w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                                                />
                                            </div>

                                            <button
                                                @click="scheduleEmail"
                                                type="button"
                                                :disabled="form.processing"
                                                class="w-full inline-flex justify-center items-center rounded-md bg-indigo-600 px-4 py-3 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                                            >
                                                <svg class="mr-2 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                </svg>
                                                Schedule Campaign
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div class="mt-6 flex justify-between">
                                <button
                                    @click="goToStep(1)"
                                    type="button"
                                    class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50"
                                >
                                    <svg class="mr-2 -ml-1 h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 17l-5-5m0 0l5-5m-5 5h12" />
                                    </svg>
                                    Back
                                </button>
                                <button
                                    @click="saveDraft"
                                    type="button"
                                    :disabled="form.processing"
                                    class="inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm hover:bg-gray-50 disabled:opacity-50"
                                >
                                    Save as Draft
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Right Sidebar - Preview Panel (Step 2 only) -->
                <div v-show="currentStep === 2" class="lg:col-span-1">
                    <div class="bg-white overflow-hidden shadow-sm sm:rounded-lg p-6 sticky top-6">
                        <h3 class="text-lg font-medium text-gray-900 mb-4">Email Preview</h3>
                        <div class="space-y-3 text-sm">
                            <div>
                                <span class="font-medium text-gray-700">From:</span>
                                <span class="ml-2 text-gray-900">{{ form.from_name }} &lt;{{ form.from_email }}&gt;</span>
                            </div>
                            <div>
                                <span class="font-medium text-gray-700">Subject:</span>
                                <span class="ml-2 text-gray-900">{{ form.subject_line || '(No subject)' }}</span>
                            </div>
                            <div class="flex items-center gap-4">
                                <div class="flex items-center">
                                    <span class="font-medium text-gray-700">Open Tracking:</span>
                                    <span class="ml-2">
                                        <svg v-if="form.track_opens" class="h-5 w-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                                        </svg>
                                        <span v-else class="text-gray-400">Disabled</span>
                                    </span>
                                </div>
                                <div class="flex items-center">
                                    <span class="font-medium text-gray-700">Click Tracking:</span>
                                    <span class="ml-2">
                                        <svg v-if="form.track_clicks" class="h-5 w-5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 13l4 4L19 7" />
                                        </svg>
                                        <span v-else class="text-gray-400">Disabled</span>
                                    </span>
                                </div>
                            </div>
                            <div>
                                <a href="#" class="text-indigo-600 hover:text-indigo-800 text-xs">View Web Version</a>
                            </div>
                            <div class="mt-4 pt-4 border-t border-gray-200">
                                <div class="bg-gray-50 rounded p-4 max-h-96 overflow-y-auto" v-html="form.message || '<p class=\'text-gray-400\'>Your message will appear here...</p>'"></div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </form>
        </div>
    </BrandLayout>
</template>

<style scoped>
.prose {
    color: #374151;
}
</style>
