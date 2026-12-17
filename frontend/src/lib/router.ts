export type AdminSection =
  | 'overview'
  | 'brands'
  | 'users'
  | 'activity'
  | 'settings'
  | 'system-settings'
  | 'smtp-servers'
  | 'ai-providers'
  | 'ai-assistant'

export type BrandSection =
  | 'brand-overview'
  | 'brand-campaigns'
  | 'brand-templates'
  | 'brand-transactional'
  | 'brand-lists'
  | 'brand-subscribers'
  | 'brand-automations'
  | 'brand-blocklist'
  | 'brand-logs'
  | 'brand-settings'

export type ListTab = 'subscribers' | 'custom-fields' | 'subscribe-form'

export type AppRoute =
  | { kind: 'install' }
  | { kind: 'login' }
  | { kind: 'public-subscribe'; brandSlug: string; listId: number }
  | { kind: 'global'; section: AdminSection }
  | { kind: 'brand'; brandId: number; section: BrandSection }
  | { kind: 'brand-campaign-new'; brandId: number }
  | { kind: 'brand-campaign-report'; brandId: number; campaignId: number }
  | { kind: 'brand-automation-edit'; brandId: number; automationId: number }
  | {
      kind: 'list'
      brandId: number
      listId: number
      tab: ListTab
    }
  | {
      kind: 'list-settings'
      brandId: number
      listId: number
    }

const GLOBAL_PATH_TO_SECTION: Record<string, AdminSection> = {
  '': 'overview',
  overview: 'overview',
  brands: 'brands',
  users: 'users',
  activity: 'activity',
  settings: 'settings',
  'system-settings': 'system-settings',
  'smtp-servers': 'smtp-servers',
  'ai-providers': 'ai-providers',
  assistant: 'ai-assistant',
  'ai-assistant': 'ai-assistant',
}

const BRAND_SEGMENT_TO_SECTION: Record<string, BrandSection> = {
  '': 'brand-overview',
  overview: 'brand-overview',
  campaigns: 'brand-campaigns',
  templates: 'brand-templates',
  transactional: 'brand-transactional',
  lists: 'brand-lists',
  subscribers: 'brand-subscribers',
  automations: 'brand-automations',
  blocklist: 'brand-blocklist',
  logs: 'brand-logs',
  settings: 'brand-settings',
}

const BRAND_SECTION_TO_SEGMENT: Record<BrandSection, string> = {
  'brand-overview': '',
  'brand-campaigns': '/campaigns',
  'brand-templates': '/templates',
  'brand-transactional': '/transactional',
  'brand-lists': '/lists',
  'brand-subscribers': '/subscribers',
  'brand-automations': '/automations',
  'brand-blocklist': '/blocklist',
  'brand-logs': '/logs',
  'brand-settings': '/settings',
}

const LIST_SEGMENT_TO_TAB: Record<string, ListTab> = {
  '': 'subscribers',
  subscribers: 'subscribers',
  'custom-fields': 'custom-fields',
  'subscribe-form': 'subscribe-form',
}

export function buildPath(route: AppRoute): string {
  if (route.kind === 'install') {
    return '/install'
  }
  if (route.kind === 'login') {
    return '/login'
  }
  if (route.kind === 'public-subscribe') {
    return `/subscribe/${route.brandSlug}/${route.listId}`
  }
  if (route.kind === 'global') {
    if (route.section === 'ai-assistant') {
      return '/assistant'
    }
    return `/${route.section}`
  }
  if (route.kind === 'brand-campaign-new') {
    return `/brands/${route.brandId}/campaigns/new`
  }
  if (route.kind === 'brand-campaign-report') {
    return `/brands/${route.brandId}/campaigns/${route.campaignId}/report`
  }
  if (route.kind === 'brand-automation-edit') {
    return `/brands/${route.brandId}/automations/${route.automationId}`
  }
  if (route.kind === 'list-settings') {
    return `/brands/${route.brandId}/lists/${route.listId}/settings`
  }
  if (route.kind === 'list') {
    return route.tab === 'subscribers'
      ? `/brands/${route.brandId}/lists/${route.listId}`
      : `/brands/${route.brandId}/lists/${route.listId}/${route.tab}`
  }
  return `/brands/${route.brandId}${BRAND_SECTION_TO_SEGMENT[route.section]}`
}

export function parsePath(pathname: string): AppRoute {
  const trimmed = pathname.replace(/^\/+|\/+$/g, '')
  const segments = trimmed ? trimmed.split('/') : []

  if (segments[0] === 'install') {
    return { kind: 'install' }
  }

  if (segments[0] === 'login') {
    return { kind: 'login' }
  }

  if (segments[0] === 'subscribe' && segments.length >= 3) {
    const listId = Number(segments[2])
    if (Number.isInteger(listId) && listId > 0) {
      return {
        kind: 'public-subscribe',
        brandSlug: segments[1] || 'brand',
        listId,
      }
    }
  }

  if (segments[0] === 'brands' && segments.length >= 2) {
    const brandId = Number(segments[1])
    if (Number.isInteger(brandId) && brandId > 0) {
      if (segments[2] === 'campaigns' && segments[3] === 'new') {
        return { kind: 'brand-campaign-new', brandId }
      }
      if (
        segments[2] === 'campaigns' &&
        segments.length >= 5 &&
        segments[4] === 'report'
      ) {
        const campaignId = Number(segments[3])
        if (Number.isInteger(campaignId) && campaignId > 0) {
          return { kind: 'brand-campaign-report', brandId, campaignId }
        }
      }
      if (segments[2] === 'automations' && segments.length >= 4) {
        const automationId = Number(segments[3])
        if (Number.isInteger(automationId) && automationId > 0) {
          return { kind: 'brand-automation-edit', brandId, automationId }
        }
      }
      if (segments[2] === 'lists' && segments.length >= 4) {
        const listId = Number(segments[3])
        if (Number.isInteger(listId) && listId > 0) {
          const tabSeg = segments[4] ?? ''
          if (tabSeg === 'settings') {
            return { kind: 'list-settings', brandId, listId }
          }
          const tab = LIST_SEGMENT_TO_TAB[tabSeg] ?? 'subscribers'
          return { kind: 'list', brandId, listId, tab }
        }
      }
      const subSegment = segments[2] ?? ''
      const section = BRAND_SEGMENT_TO_SECTION[subSegment] ?? 'brand-overview'
      return { kind: 'brand', brandId, section }
    }
  }

  const first = segments[0] ?? ''
  const section = GLOBAL_PATH_TO_SECTION[first] ?? 'overview'
  return { kind: 'global', section }
}
