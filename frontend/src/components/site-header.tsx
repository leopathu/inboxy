import { ArrowLeft, Bot, Moon, Plus, Sun } from 'lucide-react'

import type { AdminSection, BrandSection } from '@/components/admin-sidebar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import type { Brand } from '@/lib/api'
import {
  resolveTheme,
  toggleRenderedTheme,
  type ThemePreference,
} from '@/lib/theme'

interface SiteHeaderProps {
  activeSection: AdminSection
  selectedBrand: Brand | null
  activeBrandSection: BrandSection
  onExitBrand: () => void
  apiOnline: boolean | null
  maintenanceMode: boolean
  themePreference: ThemePreference
  onThemeChange: (next: ThemePreference) => void
  onQuickAddUser: () => void
  onOpenCopilot?: () => void
}

const sectionMeta: Record<AdminSection, { title: string; subtitle: string }> = {
  overview: {
    title: 'Overview',
    subtitle: 'Operational telemetry and recent workspace activity',
  },
  brands: {
    title: 'Brands',
    subtitle: 'Sender identities, sending limits, and brand administrators',
  },
  users: {
    title: 'Users',
    subtitle: 'Manage workspace members, roles, and access status',
  },
  activity: {
    title: 'Activity Logs',
    subtitle: 'Immutable audit trail across administrative actions',
  },
  settings: {
    title: 'Settings',
    subtitle: 'Workspace policies, security defaults, and appearance',
  },
  'system-settings': {
    title: 'System Settings',
    subtitle: 'Company profile, credentials, timezone, and API key',
  },
  'smtp-servers': {
    title: 'SMTP Servers',
    subtitle: 'Manage Amazon SES, SendGrid, Mailgun, and custom SMTP relays',
  },
  'ai-providers': {
    title: 'AI Providers',
    subtitle: 'Connect OpenAI, Claude, AWS Bedrock, Azure AI Foundry, Gemini, or custom LLMs',
  },
  'ai-assistant': {
    title: 'AI Copilot',
    subtitle: 'Chat with your AI assistant to analyze metrics and manage Inboxy',
  },
}

const brandSectionMeta: Record<
  BrandSection,
  { title: string; subtitle: string }
> = {
  'brand-overview': {
    title: 'Brand Overview',
    subtitle: 'Brand sending volume, quota status, and recent activity',
  },
  'brand-campaigns': {
    title: 'Campaigns',
    subtitle: 'Create and track email campaigns for this brand',
  },
  'brand-templates': {
    title: 'Templates Library',
    subtitle: 'Create, edit, and reuse saved email templates across campaigns',
  },
  'brand-transactional': {
    title: 'Transactional API',
    subtitle: 'Low-latency OTP, receipt, and password reset delivery via REST & API keys',
  },
  'brand-lists': {
    title: 'Lists',
    subtitle: 'Manage subscriber lists and single or double opt-in rules',
  },
  'brand-subscribers': {
    title: 'Subscribers',
    subtitle: 'Manage brand audience contacts and subscription status',
  },
  'brand-automations': {
    title: 'Automations',
    subtitle: 'Design visual email automation flows, triggers, delays, and branches',
  },
  'brand-blocklist': {
    title: 'Blocklist',
    subtitle: 'Suppress blocked email addresses and domains across lists and campaigns',
  },
  'brand-logs': {
    title: 'Sending Logs',
    subtitle: 'Brand-scoped audit events and delivery history',
  },
  'brand-settings': {
    title: 'Brand Settings',
    subtitle: 'Update sender identity, logo, and sending limits',
  },
}

export function SiteHeader({
  activeSection,
  selectedBrand,
  activeBrandSection,
  onExitBrand,
  apiOnline,
  maintenanceMode,
  themePreference,
  onThemeChange,
  onQuickAddUser,
  onOpenCopilot,
}: SiteHeaderProps) {
  const current = selectedBrand
    ? brandSectionMeta[activeBrandSection]
    : sectionMeta[activeSection]
  const renderedTheme = resolveTheme(themePreference)

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-2 border-b bg-background/95 px-4 backdrop-blur supports-backdrop-filter:bg-background/75">
      <div className="flex min-w-0 items-center gap-2">
        <SidebarTrigger className="-ml-1" aria-label="Toggle navigation sidebar" />
        <Separator orientation="vertical" className="mr-1 h-4" />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-none">
            {selectedBrand
              ? `${selectedBrand.brand_name} · ${current.title}`
              : current.title}
          </p>
          <p className="hidden truncate text-xs text-muted-foreground sm:block">
            {current.subtitle}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {maintenanceMode && (
          <Badge variant="destructive" className="hidden sm:inline-flex">
            Maintenance Mode
          </Badge>
        )}
        <Badge
          variant={apiOnline ? 'secondary' : 'outline'}
          className="hidden md:inline-flex"
        >
          {apiOnline === true
            ? 'FastAPI Live'
            : apiOnline === false
              ? 'API Offline'
              : 'Connecting...'}
        </Badge>

        {onOpenCopilot && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={onOpenCopilot}
            title="Open AI Copilot (Ctrl/Cmd+K)"
          >
            <Bot className="size-4" aria-hidden="true" />
            <span className="hidden sm:inline">AI Copilot</span>
          </Button>
        )}

        {selectedBrand ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onExitBrand}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>All Brands</span>
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onQuickAddUser}
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Invite User</span>
          </Button>
        )}

        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={
            renderedTheme === 'dark'
              ? 'Switch to light theme'
              : 'Switch to dark theme'
          }
          onClick={() => onThemeChange(toggleRenderedTheme(themePreference))}
        >
          {renderedTheme === 'dark' ? (
            <Sun className="size-4" aria-hidden="true" />
          ) : (
            <Moon className="size-4" aria-hidden="true" />
          )}
        </Button>
      </div>
    </header>
  )
}
