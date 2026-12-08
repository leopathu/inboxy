import type {
  AutomationBranchType,
  AutomationEdge,
  AutomationFlowGraph,
  AutomationNode,
  AutomationNodeType,
  AutomationTriggerType,
  Brand,
} from '@/lib/api'

export interface AutomationTemplatePreset {
  key: 'welcome' | 'split' | 'reengagement' | 'blank'
  name: string
  description: string
  triggerType: AutomationTriggerType
  stepCountLabel: string
  buildFlow: (brand: Brand, listId: number | null) => AutomationFlowGraph
}

let uidCounter = 100
export function nextGraphId(prefix: string): string {
  uidCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`
}

export function createDefaultNode(
  type: AutomationNodeType,
  brand: Brand,
  listId: number | null
): AutomationNode {
  const id = nextGraphId(type)
  if (type === 'send_email') {
    return {
      id,
      type,
      label: 'Send Email',
      config: {
        subject: `Update from ${brand.brand_name}`,
        from_name: brand.from_name,
        from_email: brand.from_email,
        reply_to_email: brand.reply_to_email,
        body_html: `<p>Hi [Name,fallback=there],</p><p>Here is a quick update from <strong>${brand.brand_name}</strong>.</p><p><a href="[unsubscribe]">Unsubscribe</a></p>`,
        track_opens: true,
        track_clicks: true,
      },
    }
  }
  if (type === 'delay') {
    return {
      id,
      type,
      label: 'Wait 2 days',
      config: {
        amount: 2,
        unit: 'days',
      },
    }
  }
  if (type === 'condition') {
    return {
      id,
      type,
      label: 'Opened previous email?',
      config: {
        rule: 'opened_email',
        value: 'any',
      },
    }
  }
  if (type === 'list_action') {
    return {
      id,
      type,
      label: 'Update Subscriber',
      config: {
        action: 'add_tag',
        value: 'engaged',
        target_list_id: listId,
      },
    }
  }
  if (type === 'exit') {
    return {
      id,
      type,
      label: 'Goal Reached / Exit',
      config: {},
    }
  }
  return {
    id,
    type: 'trigger',
    label: 'When subscriber joins list',
    config: {
      trigger_type: 'list_subscribe',
      list_id: listId,
      tag: '',
    },
  }
}

/**
 * Insert a new node after `sourceId` along `branch`, splicing cleanly before
 * any existing child connected to `(sourceId, branch)`.
 */
export function insertNodeOnBranch(
  flow: AutomationFlowGraph,
  sourceId: string,
  branch: AutomationBranchType,
  newNode: AutomationNode
): AutomationFlowGraph {
  const existingEdge = flow.edges.find(
    (e) => e.source === sourceId && e.branch === branch
  )

  const filteredEdges = existingEdge
    ? flow.edges.filter((e) => e.id !== existingEdge.id)
    : [...flow.edges]

  const nextEdges: AutomationEdge[] = [
    ...filteredEdges,
    {
      id: nextGraphId('edge'),
      source: sourceId,
      target: newNode.id,
      branch,
    },
  ]

  // Connect previous downstream target to the newly inserted node unless it's terminal
  if (existingEdge && newNode.type !== 'exit') {
    nextEdges.push({
      id: nextGraphId('edge'),
      source: newNode.id,
      target: existingEdge.target,
      branch: newNode.type === 'condition' ? 'yes' : 'default',
    })
  }

  return {
    nodes: [...flow.nodes, newNode],
    edges: nextEdges,
  }
}

/**
 * Delete a node cleanly: if it has a single default continuation, splice parent -> child;
 * if it is a condition node (or terminal), prune unreachable descendants.
 */
export function deleteNodeFromGraph(
  flow: AutomationFlowGraph,
  nodeId: string
): AutomationFlowGraph {
  const target = flow.nodes.find((n) => n.id === nodeId)
  if (!target || target.type === 'trigger') return flow

  const incoming = flow.edges.find((e) => e.target === nodeId)
  const outgoing = flow.edges.filter((e) => e.source === nodeId)

  let nextEdges = flow.edges.filter(
    (e) => e.source !== nodeId && e.target !== nodeId
  )

  if (incoming && target.type !== 'condition' && outgoing.length === 1) {
    nextEdges.push({
      id: nextGraphId('edge'),
      source: incoming.source,
      target: outgoing[0].target,
      branch: incoming.branch,
    })
  }

  // Prune any orphaned nodes unreachable from trigger
  const trigger = flow.nodes.find((n) => n.type === 'trigger')
  if (!trigger) return flow

  const reachable = new Set<string>([trigger.id])
  let added = true
  while (added) {
    added = false
    for (const edge of nextEdges) {
      if (reachable.has(edge.source) && !reachable.has(edge.target)) {
        reachable.add(edge.target)
        added = true
      }
    }
  }

  nextEdges = nextEdges.filter(
    (e) => reachable.has(e.source) && reachable.has(e.target)
  )
  return {
    nodes: flow.nodes.filter((n) => reachable.has(n.id)),
    edges: nextEdges,
  }
}

export const AUTOMATION_TEMPLATES: AutomationTemplatePreset[] = [
  {
    key: 'welcome',
    name: 'Welcome Onboarding Series',
    description:
      'Greet new subscribers immediately, wait 2 days, then send a product guide.',
    triggerType: 'list_subscribe',
    stepCountLabel: '4 steps',
    buildFlow: (brand, listId) => ({
      nodes: [
        {
          id: 'trigger-1',
          type: 'trigger',
          label: 'When subscriber joins list',
          config: { trigger_type: 'list_subscribe', list_id: listId, tag: '' },
        },
        {
          id: 'email-1',
          type: 'send_email',
          label: 'Welcome Email #1',
          config: {
            subject: `Welcome to ${brand.brand_name}!`,
            from_name: brand.from_name,
            from_email: brand.from_email,
            reply_to_email: brand.reply_to_email,
            body_html: `<p>Hi [Name,fallback=there],</p><p>Thanks for joining <strong>${brand.brand_name}</strong>. Expect practical guides and updates right in your inbox.</p><p><a href="[unsubscribe]">Unsubscribe</a></p>`,
            track_opens: true,
            track_clicks: true,
          },
        },
        {
          id: 'delay-1',
          type: 'delay',
          label: 'Wait 2 days',
          config: { amount: 2, unit: 'days' },
        },
        {
          id: 'email-2',
          type: 'send_email',
          label: 'Getting Started Guide',
          config: {
            subject: `3 tips to get the most out of ${brand.brand_name}`,
            from_name: brand.from_name,
            from_email: brand.from_email,
            reply_to_email: brand.reply_to_email,
            body_html: `<p>Hi [Name,fallback=friend],</p><p>Ready to take the next step with <strong>${brand.brand_name}</strong>? Here are our top quick-start tips.</p><p><a href="[unsubscribe]">Unsubscribe</a></p>`,
            track_opens: true,
            track_clicks: true,
          },
        },
      ],
      edges: [
        { id: 'e-1', source: 'trigger-1', target: 'email-1', branch: 'default' },
        { id: 'e-2', source: 'email-1', target: 'delay-1', branch: 'default' },
        { id: 'e-3', source: 'delay-1', target: 'email-2', branch: 'default' },
      ],
    }),
  },
  {
    key: 'split',
    name: 'Engagement Branch Flow (Yes / No)',
    description:
      'Send an announcement, wait 3 days, check if opened, and follow up differently on each branch.',
    triggerType: 'list_subscribe',
    stepCountLabel: '6 steps · Yes/No split',
    buildFlow: (brand, listId) => ({
      nodes: [
        {
          id: 'trigger-1',
          type: 'trigger',
          label: 'Subscriber joins launch list',
          config: { trigger_type: 'list_subscribe', list_id: listId, tag: '' },
        },
        {
          id: 'email-1',
          type: 'send_email',
          label: 'Launch Announcement',
          config: {
            subject: `Big news from ${brand.brand_name}`,
            from_name: brand.from_name,
            from_email: brand.from_email,
            reply_to_email: brand.reply_to_email,
            body_html: `<p>Hi [Name,fallback=there],</p><p>Discover what we just shipped at <strong>${brand.brand_name}</strong>.</p><p><a href="[webversion]">View in browser</a> · <a href="[unsubscribe]">Unsubscribe</a></p>`,
            track_opens: true,
            track_clicks: true,
          },
        },
        {
          id: 'delay-1',
          type: 'delay',
          label: 'Wait 3 days',
          config: { amount: 3, unit: 'days' },
        },
        {
          id: 'cond-1',
          type: 'condition',
          label: 'Opened Launch Email?',
          config: { rule: 'opened_email', value: 'Launch Announcement' },
        },
        {
          id: 'action-yes',
          type: 'list_action',
          label: 'Tag as Engaged VIP',
          config: { action: 'add_tag', value: 'vip-engaged', target_list_id: listId },
        },
        {
          id: 'email-no',
          type: 'send_email',
          label: 'Gentle Reminder Resend',
          config: {
            subject: `Did you miss this from ${brand.brand_name}?`,
            from_name: brand.from_name,
            from_email: brand.from_email,
            reply_to_email: brand.reply_to_email,
            body_html: `<p>Hi [Name,fallback=there],</p><p>In case our last note slipped past your inbox, here is a quick recap.</p><p><a href="[unsubscribe]">Unsubscribe</a></p>`,
            track_opens: true,
            track_clicks: true,
          },
        },
      ],
      edges: [
        { id: 'e-1', source: 'trigger-1', target: 'email-1', branch: 'default' },
        { id: 'e-2', source: 'email-1', target: 'delay-1', branch: 'default' },
        { id: 'e-3', source: 'delay-1', target: 'cond-1', branch: 'default' },
        { id: 'e-4', source: 'cond-1', target: 'action-yes', branch: 'yes' },
        { id: 'e-5', source: 'cond-1', target: 'email-no', branch: 'no' },
      ],
    }),
  },
  {
    key: 'reengagement',
    name: 'Re-engagement Win-Back',
    description:
      'Trigger on link/inactivity event, offer a win-back incentive, and exit cleanly.',
    triggerType: 'custom_field_update',
    stepCountLabel: '4 steps',
    buildFlow: (brand, listId) => ({
      nodes: [
        {
          id: 'trigger-1',
          type: 'trigger',
          label: 'Custom field updated (inactive)',
          config: {
            trigger_type: 'custom_field_update',
            list_id: listId,
            tag: 'inactive_30d',
          },
        },
        {
          id: 'email-1',
          type: 'send_email',
          label: 'We Miss You Offer',
          config: {
            subject: `Come back to ${brand.brand_name}`,
            from_name: brand.from_name,
            from_email: brand.from_email,
            reply_to_email: brand.reply_to_email,
            body_html: `<p>Hi [Name,fallback=friend],</p><p>We saved something special for you at <strong>${brand.brand_name}</strong>.</p><p><a href="[unsubscribe]">Unsubscribe</a></p>`,
            track_opens: true,
            track_clicks: true,
          },
        },
        {
          id: 'delay-1',
          type: 'delay',
          label: 'Wait 5 days',
          config: { amount: 5, unit: 'days' },
        },
        {
          id: 'exit-1',
          type: 'exit',
          label: 'Complete Win-Back',
          config: {},
        },
      ],
      edges: [
        { id: 'e-1', source: 'trigger-1', target: 'email-1', branch: 'default' },
        { id: 'e-2', source: 'email-1', target: 'delay-1', branch: 'default' },
        { id: 'e-3', source: 'delay-1', target: 'exit-1', branch: 'default' },
      ],
    }),
  },
  {
    key: 'blank',
    name: 'Blank Visual Flow',
    description: 'Start with a single Trigger and design every step yourself.',
    triggerType: 'list_subscribe',
    stepCountLabel: '1 step',
    buildFlow: (_brand, listId) => ({
      nodes: [
        {
          id: 'trigger-1',
          type: 'trigger',
          label: 'When subscriber joins list',
          config: { trigger_type: 'list_subscribe', list_id: listId, tag: '' },
        },
      ],
      edges: [],
    }),
  },
]
