# Marketing Automation System - Architecture & Implementation Guide

## Overview
This document outlines the comprehensive marketing automation system that enables visual workflow building, event-driven execution, and production-level scalability for email marketing campaigns.

## System Components

### 1. Database Schema

#### automation_workflows
Main container for automation workflows.

```
- id: Primary key
- brand_id: FK to brands
- name: Workflow name
- description: Workflow description
- status: draft | active | paused | archived
- canvas_data: JSON (canvas state: zoom, pan, positions)
- version: Integer (versioning support)
- published_at: When workflow was published
- total_entered: Counter - contacts entered
- total_completed: Counter - completed workflows
- total_active: Counter - currently active  
- created_at, updated_at, deleted_at
```

#### automation_nodes
Individual nodes in the workflow (triggers, actions, conditions).

```
- id: Primary key
- workflow_id: FK to automation_workflows
- node_id: UUID (unique identifier for canvas)
- type: trigger | action | condition | logic
- node_type: Specific type (email_opened, send_email, if_else, wait, etc)
- label: Custom node label
- config: JSON (node-specific configuration)
- position: JSON {x, y} canvas coordinates
- executions: Counter - total executions
- successes: Counter - successful executions
- failures: Counter - failed executions
- created_at, updated_at
```

#### automation_connections
Arrows/edges connecting nodes.

```
- id: Primary key
- workflow_id: FK to automation_workflows
- connection_id: UUID
- source_node_id: References automation_nodes.node_id
- target_node_id: References automation_nodes.node_id
- source_handle: For conditional branches (yes/no output)
- target_handle: For multiple inputs
- created_at, updated_at
```

#### automation_executions
Per-contact workflow execution instances.

```
- id: Primary key
- workflow_id: FK to automation_workflows
- subscriber_id: FK to subscribers
- current_node_id: Which node contact is currently at
- status: waiting | running | completed | failed | cancelled
- state_data: JSON (execution state, variables, context)
- started_at: When execution began
- completed_at: When execution finished
- next_execution_at: For scheduled waits/delays
- error_message: Error details if failed
- retry_count: Number of retry attempts
- created_at, updated_at
```

#### automation_logs
Detailed audit trail for each node execution.

```
- id: Primary key
- execution_id: FK to automation_executions
- node_id: Node that was executed
- node_type: Type of node
- status: pending | success | failed | skipped
- message: Human-readable log message
- data: JSON (action-specific data)
- executed_at: Timestamp of execution
- execution_time_ms: Performance metric
- created_at, updated_at
```

#### automation_events
Event queue for triggering workflows.

```
- id: Primary key
- brand_id: FK to brands
- event_type: subscriber_added, email_opened, purchase_completed, etc
- subscriber_id: FK to subscribers (optional)
- event_data: JSON (event-specific payload)
- status: pending | processed | failed
- processed_at: When event was processed
- retry_count: Retry attempts
- created_at, updated_at
```

## Node Types & Definitions

### TRIGGERS (Start Events)

#### User/Subscriber Events
- **subscriber_added**: User subscribes to list
  - Config: list_id
- **tag_added**: Tag applied to contact
  - Config: tag_name
- **tag_removed**: Tag removed from contact
  - Config: tag_name
- **contact_created**: New contact created
- **contact_updated**: Contact field updated
  - Config: field_name, condition
- **segment_joined**: Contact enters segment
  - Config: segment_id

#### Email Engagement
- **email_opened**: Subscriber opens any/specific campaign
  - Config: campaign_id (optional), within_hours
- **email_clicked**: Link clicked in campaign
  - Config: campaign_id, link_url (optional)
- **email_not_opened**: No open within X days
  - Config: campaign_id, days

#### Time-Based
- **birthday**: Contact's birthday
  - Config: days_before (0 = on birthday)
- **anniversary**: Subscription anniversary
  - Config: years, days_before
- **inactive_for_days**: No activity for X days
  - Config: days, activity_types

#### E-commerce
- **purchase_completed**: Order completed
  - Config: min_amount, product_id (optional)
- **cart_abandoned**: Cart not completed
  - Config: wait_hours
- **product_viewed**: Specific product viewed
  - Config: product_id

#### Form & Web
- **form_submitted**: Form submission
  - Config: form_id
- **page_visited**: Specific URL visited
  - Config: url_pattern, visit_count

#### CRM
- **crm_stage_changed**: Deal stage updated
  - Config: from_stage, to_stage

#### Integration
- **webhook_received**: External webhook
  - Config: webhook_url, authentication
- **api_event**: Custom API event
  - Config: event_name, payload_schema
- **sms_reply_received**: SMS response
  - Config: keyword (optional)

### ACTIONS

#### Email & Messaging
- **send_email**: Send email template
  - Config: template_id, from_name, from_email, subject, personalization
- **send_sms**: Send SMS message
  - Config: message, from_number
- **send_whatsapp**: WhatsApp message
  - Config: template_id, params
- **send_push_notification**: Push notification
  - Config: title, body, action_url

#### Contact Management
- **add_tag**: Apply tag to contact
  - Config: tag_name
- **remove_tag**: Remove tag from contact
  - Config: tag_name
- **update_field**: Update contact field
  - Config: field_name, value (supports variables)
- **add_to_list**: Add to email list
  - Config: list_id
- **remove_from_list**: Remove from list
  - Config: list_id
- **assign_to_owner**: Assign sales owner
  - Config: user_id
- **move_crm_stage**: Update CRM stage
  - Config: stage_id

#### Workflow Control
- **wait_time**: Wait for duration
  - Config: wait_type (minutes/hours/days), value
- **wait_until_date**: Wait until specific date
  - Config: date_field, time
- **wait_until_condition**: Wait until condition true
  - Config: condition, max_wait_days
- **end_workflow**: Stop execution
- **jump_to_step**: Go to specific node
  - Config: target_node_id
- **trigger_workflow**: Start another workflow
  - Config: workflow_id, pass_data

#### Integrations
- **call_webhook**: HTTP request
  - Config: url, method, headers, body
- **add_to_google_sheet**: Append row
  - Config: spreadsheet_id, sheet_name, values
- **send_slack_message**: Slack notification
  - Config: channel, message, mentions
- **create_crm_deal**: Create deal/opportunity
  - Config: title, amount, stage
- **call_external_api**: Generic API call
  - Config: endpoint, method, auth, payload

### CONDITIONS / LOGIC

#### Branching
- **if_else**: Conditional split
  - Config: condition_type, field, operator, value
  - Outputs: yes_handle, no_handle
- **multi_condition**: Multiple conditions
  - Config: conditions[], match_all (AND/OR)
  - Outputs: multiple branches

#### Advanced Logic
- **ab_split**: A/B test split
  - Config: variant_a_percent, variant_b_percent
  - Outputs: variant_a, variant_b
- **random_split**: Random distribution
  - Config: splits[] (percentages)
  - Outputs: split_1, split_2, split_n

#### Condition Types
- **email_opened_within**: Check if email opened in timeframe
- **link_clicked**: Check if specific link clicked
- **field_value**: Compare field value
- **purchase_amount**: Compare purchase amount
- **location_check**: Geographic condition
- **engagement_score**: Engagement score threshold
- **segment_membership**: In specific segment
- **tag_exists**: Has specific tag

## Workflow Execution Engine

### Architecture

```
┌─────────────────┐
│  Event Occurs   │
│ (Trigger Fired) │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Create Event in │
│automation_events│
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Event Processor│
│  (Queue Worker) │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Find Active     │
│ Workflows with  │
│ Matching Trigger│
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Create Execution│
│ Instance per    │
│ Subscriber      │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Node Executor  │
│  (Queue Worker) │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│ Execute Current │
│ Node Action     │
└────────┬────────┘
         │
         ▼
┌─────────────────┐
│  Log Result to  │
│ automation_logs │
└────────┬────────┘
         │
         ▼
    ┌───┴────┐
    │Success?│
    └───┬────┘
        │
   Yes  │  No
    ┌───▼───┐  ┌────────┐
    │Move to│  │ Retry  │
    │ Next  │  │or Fail │
    │ Node  │  └────────┘
    └───────┘
```

### Queue Design

#### Queues
1. **automation-events** - High priority, processes triggers
2. **automation-execution** - Medium priority, executes workflow nodes
3. **automation-waits** - Low priority, scheduled/delayed actions

#### Jobs

**ProcessAutomationEvent**
- Consumes events from automation_events table
- Finds matching workflows with trigger
- Creates execution instances
- Dispatches ExecuteAutomationNode job

**ExecuteAutomationNode**
- Retrieves execution instance
- Executes current node action
- Logs result
- Determines next node (follows connections)
- Handles conditions/branching
- Updates execution state
- Dispatches next node or completes

**ProcessScheduledWaits**
- Runs every minute via cron
- Finds executions where next_execution_at <= now()
- Dispatches ExecuteAutomationNode for each

### Idempotency

Each execution has unique combination:
- workflow_id
- subscriber_id
- started_at timestamp

Use database transactions and locks to prevent duplicate processing.

### Retry Strategy

```php
// In Job
public $tries = 3;
public $backoff = [60, 300, 900]; // 1min, 5min, 15min

// Exponential backoff with jitter
```

### State Management

**state_data JSON structure:**
```json
{
  "variables": {
    "user_name": "John",
    "product_id": 123
  },
  "execution_path": ["node_1", "node_2", "node_3"],
  "branch_taken": "yes",
  "ab_variant": "A"
}
```

## Frontend - Visual Builder

### Technology Stack
- **@vue-flow/core** - Canvas drag-drop
- **@vue-flow/controls** - Zoom, pan controls
- **@vue-flow/background** - Grid background
- **Pinia** - State management
- **TailwindCSS** - Styling

### UI Layout

```
┌─────────────────────────────────────────────────────────────┐
│  Automation Builder - "Welcome Email Series"        [Save]  │
├────────┬────────────────────────────────────┬───────────────┤
│        │                                    │               │
│ NODES  │         CANVAS                     │  PROPERTIES   │
│        │                                    │               │
│ 🟢     │   ┌──────────┐                     │  Node: Send   │
│Triggers│   │Subscribe │                     │  Email        │
│        │   │ to List  │                     │               │
│ • Sub  │   └────┬─────┘                     │  Template:    │
│   scri │        │                           │  [Select]     │
│   bed  │        ▼                           │               │
│ • Emai│   ┌──────────┐    ┌──────────┐     │  Subject:     │
│   l Op │   │   Wait   │───▶│  Send    │     │  [________]   │
│   ened │   │  1 Day   │    │  Email   │     │               │
│        │   └──────────┘    └────┬─────┘     │  From:        │
│ 🔵     │                        │           │  [________]   │
│Actions │                        ▼           │               │
│        │                   ┌──────────┐     │  [Configure]  │
│ • Send │                   │  Opened? │     │               │
│   Emai │                   └──┬───┬───┘     │               │
│   l    │                      │   │         │               │
│ • Add  │                  Yes │   │ No      │               │
│   Tag  │                      ▼   ▼         │               │
│        │                   [...]  [...]     │               │
│ 🟡     │                                    │               │
│Conditi │                                    │               │
│ ons    │                                    │               │
│ • If/  │                                    │               │
│   Else │                                    │               │
│ • Wait │                                    │               │
│        │                                    │               │
│        │                                    │               │
└────────┴────────────────────────────────────┴───────────────┘
```

### Node Library (Left Sidebar)

Categories:
1. 🟢 **Triggers**
   - User Events (Subscribe, Tag, Segment)
   - Email Events (Open, Click, Inactive)
   - Time Events (Birthday, Anniversary)
   - E-commerce (Purchase, Cart Abandon)
   - Forms (Submit, Page Visit)
   - Integration (Webhook, API)

2. 🔵 **Actions**
   - Email & SMS
   - Contact Management
   - Workflow Control
   - Integrations

3. 🟡 **Logic**
   - Conditions (If/Else)
   - Splits (A/B, Random)
   - Waits (Time, Date, Condition)

### Node Properties (Right Sidebar)

Dynamic form based on node type:

**Send Email Node:**
- Email Template (dropdown)
- Subject Line (text, variables supported)
- From Name (text)
- From Email (text)
- Preview Button

**Wait Node:**
- Wait Type (select: Minutes, Hours, Days, Until Date, Until Condition)
- Duration (number)
- Specific Date/Time (datetime picker)
- Condition Builder

**If/Else Node:**
- Condition Type (select)
- Field (select from contact fields)
- Operator (equals, contains, greater than, etc)
- Value (text/number/date)

**Add Tag Node:**
- Tag Name (text or select)
- Create if not exists (checkbox)

### Canvas Features

- **Drag & Drop**: Drag nodes from library to canvas
- **Auto-Connect**: Click output handle, click input handle
- **Delete**: Select node/connection, press Delete key
- **Zoom**: Mouse wheel, zoom controls
- **Pan**: Click-drag canvas background
- **Auto-Layout**: Organize nodes automatically
- **Minimap**: Overview of workflow
- **Validation**: Check for disconnected nodes, invalid config

### Save & Publish

**Draft Mode:**
- Auto-save every 30 seconds
- Validation warnings (not blocking)
- Can't execute

**Publish:**
- Full validation (blocking)
- Version increment
- Set published_at timestamp
- Activates workflow
- Creates snapshot

## Implementation Plan

### Phase 1: Foundation (Week 1-2)
✅ Database schema & migrations
✅ Eloquent models
- Controller & routes for CRUD
- Basic UI scaffolding

### Phase 2: Visual Builder (Week 3-4)
- Install @vue-flow libraries
- Create canvas component
- Implement node library sidebar
- Build properties panel
- Save/load canvas state

### Phase 3: Execution Engine (Week 5-6)
- Event capture system
- ProcessAutomationEvent job
- ExecuteAutomationNode job
- Action handlers (email, tags, etc)
- Logging system

### Phase 4: Advanced Features (Week 7-8)
- Wait/delay mechanism
- Conditional logic
- A/B split testing
- Retry & error handling
- Real-time stats dashboard

### Phase 5: Integrations (Week 9-10)
- Webhook support
- External API calls
- Google Sheets integration
- Slack integration
- Custom event API

### Phase 6: Analytics & Optimization (Week 11-12)
- Execution timeline viewer
- Performance metrics
- Workflow optimization suggestions
- A/B test results
- Engagement analytics

## API Endpoints

```
# Workflows
GET    /api/brands/{brand}/automations
POST   /api/brands/{brand}/automations
GET    /api/brands/{brand}/automations/{automation}
PUT    /api/brands/{brand}/automations/{automation}
DELETE /api/brands/{brand}/automations/{automation}

# Publish/Status
POST   /api/brands/{brand}/automations/{automation}/publish
POST   /api/brands/{brand}/automations/{automation}/pause
POST   /api/brands/{brand}/automations/{automation}/resume

# Nodes
POST   /api/brands/{brand}/automations/{automation}/nodes
PUT    /api/brands/{brand}/automations/{automation}/nodes/{node}
DELETE /api/brands/{brand}/automations/{automation}/nodes/{node}

# Connections
POST   /api/brands/{brand}/automations/{automation}/connections
DELETE /api/brands/{brand}/automations/{automation}/connections/{connection}

# Execution Stats
GET    /api/brands/{brand}/automations/{automation}/stats
GET    /api/brands/{brand}/automations/{automation}/executions
GET    /api/brands/{brand}/automations/{automation}/executions/{execution}/timeline

# Events (Trigger Externally)
POST   /api/brands/{brand}/automation-events
```

## Performance Targets

- **Event Processing**: < 2 seconds from trigger to first action
- **Node Execution**: < 500ms per node (excluding waits)
- **Concurrent Executions**: 10,000+ simultaneous workflows
- **Queue Throughput**: 1,000+ jobs/minute
- **Database Queries**: < 50ms per query
- **Canvas Render**: < 100ms for 100 nodes

## Scalability Considerations

1. **Horizontal Scaling**: Multiple queue workers
2. **Database Indexing**: All foreign keys, status fields, timestamps
3. **Caching**: Canvas data, workflow config in Redis
4. **Batch Processing**: Group similar operations
5. **Dead Letter Queue**: Failed jobs for manual review
6. **Monitoring**: Queue depth, job duration, error rates

## Security

1. **Authorization**: Verify brand ownership on all operations
2. **Validation**: Strict input validation on node configs
3. **Rate Limiting**: API endpoint limits
4. **Webhook Security**: HMAC signature verification
5. **Data Isolation**: Enforce brand_id filters
6. **Audit Trail**: Log all workflow changes

## Testing Strategy

1. **Unit Tests**: Action handlers, condition evaluators
2. **Integration Tests**: Full workflow execution
3. **Load Tests**: 10k concurrent executions
4. **E2E Tests**: UI workflow creation & execution
5. **Chaos Tests**: Random failures, retries

This architecture provides a production-ready foundation for a visual automation system that can scale to millions of contacts while maintaining real-time responsiveness.
