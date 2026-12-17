import type { MouseEvent } from 'react'
import {
  Activity,
  ArrowLeft,
  Ban,
  Bot,
  Building2,
  ChevronsUpDown,
  Command,
  FileCode2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Mail,
  Server,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Users,
  Workflow,
  Zap,
} from 'lucide-react'

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from '@/components/ui/sidebar'
import type { AuthUser, Brand } from '@/lib/api'
import { buildPath, type AdminSection, type BrandSection } from '@/lib/router'

export type { AdminSection, BrandSection }

interface AdminSidebarProps {
  currentUser: AuthUser | null
  onLogout: () => void
  activeSection: AdminSection
  onNavigate: (section: AdminSection) => void
  selectedBrand: Brand | null
  activeBrandSection: BrandSection
  onNavigateBrand: (section: BrandSection) => void
  onExitBrand: () => void
  workspaceName: string
  appLogo?: string
  apiOnline: boolean | null
}

const globalNavItems: Array<{
  id: AdminSection
  label: string
  icon: typeof LayoutDashboard
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'brands', label: 'Brands', icon: Building2 },
  { id: 'ai-assistant', label: 'AI Copilot', icon: Bot },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'activity', label: 'Activity Logs', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
]

const brandNavItems: Array<{
  id: BrandSection
  label: string
  icon: typeof LayoutDashboard
}> = [
  { id: 'brand-overview', label: 'Brand Overview', icon: LayoutDashboard },
  { id: 'brand-campaigns', label: 'Campaigns', icon: Mail },
  { id: 'brand-templates', label: 'Templates', icon: FileCode2 },
  { id: 'brand-transactional', label: 'Transactional API', icon: Zap },
  { id: 'brand-lists', label: 'Lists', icon: ListChecks },
  { id: 'brand-subscribers', label: 'Subscribers', icon: UserCheck },
  { id: 'brand-automations', label: 'Automations', icon: Workflow },
  { id: 'brand-blocklist', label: 'Blocklist', icon: Ban },
  { id: 'brand-logs', label: 'Sending Logs', icon: Activity },
  { id: 'brand-settings', label: 'Brand Settings', icon: SlidersHorizontal },
]

function brandInitials(name: string): string {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function handleSpaAnchorClick(
  event: MouseEvent<HTMLAnchorElement>,
  action: () => void
) {
  if (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  ) {
    return
  }
  event.preventDefault()
  action()
}

export function AdminSidebar({
  currentUser,
  onLogout,
  activeSection,
  onNavigate,
  selectedBrand,
  activeBrandSection,
  onNavigateBrand,
  onExitBrand,
  workspaceName,
  appLogo = '',
  apiOnline,
}: AdminSidebarProps) {
  const isBrandRestricted =
    currentUser?.assigned_brand_id !== null &&
    currentUser?.assigned_brand_id !== undefined
  const isGlobalAdmin = currentUser?.role === 'admin' && !isBrandRestricted
  const displayName =
    currentUser?.name ||
    (selectedBrand ? `${selectedBrand.brand_name} Admin` : 'Admin')
  const displayEmail =
    currentUser?.email ||
    (selectedBrand ? selectedBrand.admin_email : 'admin@inboxy.dev')
  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            {selectedBrand ? (
              <SidebarMenuButton
                size="lg"
                tooltip={selectedBrand.brand_name}
                render={
                  <a
                    href={buildPath({
                      kind: 'brand',
                      brandId: selectedBrand.id,
                      section: 'brand-overview',
                    })}
                    onClick={(e) =>
                      handleSpaAnchorClick(e, () =>
                        onNavigateBrand('brand-overview')
                      )
                    }
                  />
                }
              >
                <Avatar className="size-8 rounded-lg border">
                  {selectedBrand.brand_logo ? (
                    <AvatarImage
                      src={selectedBrand.brand_logo}
                      alt={`${selectedBrand.brand_name} logo`}
                    />
                  ) : null}
                  <AvatarFallback className="rounded-lg bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
                    {brandInitials(selectedBrand.brand_name)}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">
                    {selectedBrand.brand_name}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {selectedBrand.from_email}
                  </span>
                </div>
              </SidebarMenuButton>
            ) : (
              <SidebarMenuButton
                size="lg"
                tooltip={workspaceName}
                render={
                  <a
                    href={buildPath({ kind: 'global', section: 'overview' })}
                    onClick={(e) =>
                      handleSpaAnchorClick(e, () => onNavigate('overview'))
                    }
                  />
                }
              >
                {!appLogo || appLogo === '/inboxy-logo.png' ? (
                  <>
                    <div className="flex aspect-square size-8 shrink-0 items-center justify-center rounded-lg border bg-white p-0.5 group-data-[collapsible=icon]:flex hidden">
                      <img
                        src="/inboxy-icon.png"
                        alt={workspaceName}
                        className="size-full object-contain"
                      />
                    </div>
                    <div className="flex w-full items-center gap-2 group-data-[collapsible=icon]:hidden">
                      <div className="flex h-8 items-center rounded-md bg-white px-2 py-1 shadow-xs">
                        <img
                          src="/inboxy-logo.png"
                          alt={workspaceName}
                          className="h-6 w-auto max-w-[116px] object-contain"
                        />
                      </div>
                      <span className="truncate text-xs font-medium text-muted-foreground">
                        {workspaceName !== 'Inboxy' &&
                        workspaceName !== 'Inboxy Cloud'
                          ? workspaceName
                          : 'Console'}
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <Avatar className="size-8 rounded-lg border bg-white">
                      <AvatarImage src={appLogo} alt={`${workspaceName} logo`} />
                      <AvatarFallback className="rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                        <Command className="size-4" aria-hidden="true" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-semibold">
                        {workspaceName}
                      </span>
                      <span className="truncate text-xs text-muted-foreground">
                        Admin Console
                      </span>
                    </div>
                  </>
                )}
              </SidebarMenuButton>
            )}
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {selectedBrand ? (
          <>
            <SidebarGroup>
              <SidebarGroupLabel>Brand Workspace</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {brandNavItems.map((item) => {
                    const Icon = item.icon
                    const isActive = activeBrandSection === item.id
                    const href = buildPath({
                      kind: 'brand',
                      brandId: selectedBrand.id,
                      section: item.id,
                    })
                    return (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton
                          isActive={isActive}
                          aria-current={isActive ? 'page' : undefined}
                          tooltip={item.label}
                          render={
                            <a
                              href={href}
                              onClick={(e) =>
                                handleSpaAnchorClick(e, () =>
                                  onNavigateBrand(item.id)
                                )
                              }
                            />
                          }
                        >
                          <Icon aria-hidden="true" />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            {!isBrandRestricted && (
              <SidebarGroup>
                <SidebarGroupLabel>Portal</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        tooltip="Back to All Brands"
                        render={
                          <a
                            href={buildPath({ kind: 'global', section: 'brands' })}
                            onClick={(e) => handleSpaAnchorClick(e, onExitBrand)}
                          />
                        }
                      >
                        <ArrowLeft aria-hidden="true" />
                        <span>All Brands</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
          </>
        ) : (
          <>
            <SidebarGroup>
              <SidebarGroupLabel>Platform</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {globalNavItems.map((item) => {
                    const Icon = item.icon
                    const isActive = activeSection === item.id
                    const href = buildPath({ kind: 'global', section: item.id })
                    return (
                      <SidebarMenuItem key={item.id}>
                        <SidebarMenuButton
                          isActive={isActive}
                          aria-current={isActive ? 'page' : undefined}
                          tooltip={item.label}
                          render={
                            <a
                              href={href}
                              onClick={(e) =>
                                handleSpaAnchorClick(e, () =>
                                  onNavigate(item.id)
                                )
                              }
                            />
                          }
                        >
                          <Icon aria-hidden="true" />
                          <span>{item.label}</span>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    )
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>

            {isGlobalAdmin && (
              <SidebarGroup>
                <SidebarGroupLabel>System</SidebarGroupLabel>
                <SidebarGroupContent>
                  <SidebarMenu>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        isActive={activeSection === 'system-settings'}
                        aria-current={
                          activeSection === 'system-settings' ? 'page' : undefined
                        }
                        tooltip="System Settings"
                        render={
                          <a
                            href={buildPath({
                              kind: 'global',
                              section: 'system-settings',
                            })}
                            onClick={(e) =>
                              handleSpaAnchorClick(e, () =>
                                onNavigate('system-settings')
                              )
                            }
                          />
                        }
                      >
                        <SlidersHorizontal aria-hidden="true" />
                        <span>System Settings</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        isActive={activeSection === 'smtp-servers'}
                        aria-current={
                          activeSection === 'smtp-servers' ? 'page' : undefined
                        }
                        tooltip="SMTP Servers"
                        render={
                          <a
                            href={buildPath({
                              kind: 'global',
                              section: 'smtp-servers',
                            })}
                            onClick={(e) =>
                              handleSpaAnchorClick(e, () =>
                                onNavigate('smtp-servers')
                              )
                            }
                          />
                        }
                      >
                        <Server aria-hidden="true" />
                        <span>SMTP Servers</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        isActive={activeSection === 'ai-providers'}
                        aria-current={
                          activeSection === 'ai-providers' ? 'page' : undefined
                        }
                        tooltip="AI Providers"
                        render={
                          <a
                            href={buildPath({
                              kind: 'global',
                              section: 'ai-providers',
                            })}
                            onClick={(e) =>
                              handleSpaAnchorClick(e, () =>
                                onNavigate('ai-providers')
                              )
                            }
                          />
                        }
                      >
                        <Sparkles aria-hidden="true" />
                        <span>AI Providers</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        tooltip={
                          apiOnline === true
                            ? 'FastAPI connected'
                            : apiOnline === false
                              ? 'FastAPI offline'
                              : 'Checking FastAPI...'
                        }
                        render={
                          <a
                            href={buildPath({
                              kind: 'global',
                              section: 'system-settings',
                            })}
                            onClick={(e) =>
                              handleSpaAnchorClick(e, () =>
                                onNavigate('system-settings')
                              )
                            }
                          />
                        }
                      >
                        <ShieldCheck aria-hidden="true" />
                        <span className="flex flex-1 items-center justify-between gap-2">
                          <span>API Status</span>
                          <span
                            className={`inline-block size-2 rounded-full ${
                              apiOnline === true
                                ? 'bg-emerald-500'
                                : apiOnline === false
                                  ? 'bg-destructive'
                                  : 'bg-amber-500'
                            }`}
                            aria-label={
                              apiOnline === true
                                ? 'Connected'
                                : apiOnline === false
                                  ? 'Disconnected'
                                  : 'Checking'
                            }
                          />
                        </span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            )}
          </>
        )}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton
                    size="lg"
                    className="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
                  />
                }
              >
                <Avatar className="size-8 rounded-lg">
                  <AvatarFallback className="rounded-lg">
                    {brandInitials(displayName)}
                  </AvatarFallback>
                </Avatar>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{displayName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {displayEmail}
                  </span>
                </div>
                <ChevronsUpDown className="ml-auto size-4" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="end" className="min-w-56">
                {selectedBrand ? (
                  <>
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>
                        Brand: {selectedBrand.brand_name} ({currentUser?.role ?? 'admin'})
                      </DropdownMenuLabel>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => onNavigateBrand('brand-settings')}
                    >
                      Brand Settings
                    </DropdownMenuItem>
                    {!isBrandRestricted && (
                      <DropdownMenuItem onClick={onExitBrand}>
                        Return to All Brands
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={onLogout}>
                      <LogOut className="size-4" aria-hidden="true" />
                      <span>Sign out</span>
                    </DropdownMenuItem>
                  </>
                ) : (
                  <>
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="capitalize">
                        Signed in ({currentUser?.role ?? 'user'})
                      </DropdownMenuLabel>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => onNavigate('brands')}>
                      Manage Brands
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onNavigate('users')}>
                      Manage Team Members
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onNavigate('activity')}>
                      Inspect Audit Trail
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => onNavigate('settings')}>
                      Workspace Settings
                    </DropdownMenuItem>
                    {isGlobalAdmin && (
                      <DropdownMenuItem
                        onClick={() => onNavigate('system-settings')}
                      >
                        System Settings
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={onLogout}>
                      <LogOut className="size-4" aria-hidden="true" />
                      <span>Sign out</span>
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
