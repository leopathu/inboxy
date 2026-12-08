import { useCallback, useEffect, useState } from 'react'

import { AdminSidebar } from '@/components/admin-sidebar'
import { SiteHeader } from '@/components/site-header'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  adminApi,
  type Brand,
  type BrandList,
  type DashboardOverview,
  type WorkspaceSettings,
} from '@/lib/api'
import {
  buildPath,
  parsePath,
  type AdminSection,
  type AppRoute,
  type BrandSection,
  type ListTab,
} from '@/lib/router'
import {
  applyThemePreference,
  getStoredThemePreference,
  type ThemePreference,
} from '@/lib/theme'
import { ActivityPage } from '@/pages/activity-page'
import { AutomationBuilderPage } from '@/pages/automation-builder-page'
import { BrandDashboardPage } from '@/pages/brand-dashboard-page'
import { BrandsPage } from '@/pages/brands-page'
import { CreateCampaignPage } from '@/pages/create-campaign-page'
import { ListDetailPage } from '@/pages/list-detail-page'
import { ListSettingsPage } from '@/pages/list-settings-page'
import { OverviewPage } from '@/pages/overview-page'
import { SettingsPage } from '@/pages/settings-page'
import { SmtpServersPage } from '@/pages/smtp-servers-page'
import { SystemSettingsPage } from '@/pages/system-settings-page'
import { UsersPage } from '@/pages/users-page'

const pageTitles: Record<AdminSection, string> = {
  overview: 'Overview',
  brands: 'Brands',
  users: 'Users',
  activity: 'Activity Logs',
  settings: 'Settings',
  'system-settings': 'System Settings',
  'smtp-servers': 'SMTP Servers',
}

const brandPageTitles: Record<BrandSection, string> = {
  'brand-overview': 'Brand Overview',
  'brand-campaigns': 'Campaigns',
  'brand-lists': 'Lists',
  'brand-subscribers': 'Subscribers',
  'brand-automations': 'Automations',
  'brand-blocklist': 'Blocklist',
  'brand-logs': 'Sending Logs',
  'brand-settings': 'Brand Settings',
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    parsePath(window.location.pathname)
  )
  const [selectedBrand, setSelectedBrand] = useState<Brand | null>(null)
  const [resolvingBrand, setResolvingBrand] = useState(false)

  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    getStoredThemePreference()
  )

  const [apiOnline, setApiOnline] = useState<boolean | null>(null)
  const [overview, setOverview] = useState<DashboardOverview | null>(null)
  const [overviewLoading, setOverviewLoading] = useState(true)
  const [overviewError, setOverviewError] = useState<string | null>(null)

  const [settings, setSettings] = useState<WorkspaceSettings | null>(null)
  const [settingsLoading, setSettingsLoading] = useState(true)

  const [createUserSignal, setCreateUserSignal] = useState(0)

  const navigate = useCallback((next: AppRoute, replace = false) => {
    const nextPath = buildPath(next)
    if (window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState(null, '', nextPath)
      } else {
        window.history.pushState(null, '', nextPath)
      }
    }
    setRoute(next)
  }, [])

  // Sync canonical URL on first load and handle browser Back/Forward buttons
  useEffect(() => {
    const canonical = buildPath(route)
    if (window.location.pathname !== canonical) {
      window.history.replaceState(null, '', canonical)
    }

    const handlePopState = () => {
      setRoute(parsePath(window.location.pathname))
    }

    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  // Resolve brand details when navigating directly or via popstate to /brands/:id/*
  useEffect(() => {
    if (route.kind === 'global') {
      setSelectedBrand(null)
      setResolvingBrand(false)
      return
    }

    if (selectedBrand?.id === route.brandId) {
      return
    }

    const targetBrandId = route.brandId
    let ignore = false
    setResolvingBrand(true)

    async function loadBrand() {
      try {
        const brand = await adminApi.getBrand(targetBrandId)
        if (!ignore) {
          setSelectedBrand(brand)
        }
      } catch {
        if (!ignore) {
          setSelectedBrand(null)
          navigate({ kind: 'global', section: 'brands' }, true)
        }
      } finally {
        if (!ignore) {
          setResolvingBrand(false)
        }
      }
    }

    void loadBrand()
    return () => {
      ignore = true
    }
  }, [route, selectedBrand?.id, navigate])

  const refreshBootstrapData = useCallback(async () => {
    setOverviewLoading(true)
    setSettingsLoading(true)
    setOverviewError(null)
    try {
      const [healthRes, overviewRes, settingsRes] = await Promise.all([
        adminApi.getHealth(),
        adminApi.getOverview(),
        adminApi.getSettings(),
      ])
      setApiOnline(healthRes.status === 'ok')
      setOverview(overviewRes)
      setSettings(settingsRes)
    } catch (err) {
      setApiOnline(false)
      setOverviewError(
        err instanceof Error
          ? err.message
          : 'Unable to reach FastAPI backend on /api/v1'
      )
    } finally {
      setOverviewLoading(false)
      setSettingsLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshBootstrapData()
  }, [refreshBootstrapData])

  useEffect(() => {
    if (route.kind === 'brand-automation-edit') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `Automation Builder | ${brandLabel}`
    } else if (route.kind === 'brand-campaign-new') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `Create Campaign | ${brandLabel}`
    } else if (route.kind === 'list-settings') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `List Settings | ${brandLabel}`
    } else if (route.kind === 'list') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `List View | ${brandLabel}`
    } else if (route.kind === 'brand') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `${brandPageTitles[route.section]} | ${brandLabel}`
    } else {
      const workspaceLabel = settings?.workspace_name || 'Inboxy Admin'
      document.title = `${pageTitles[route.section]} | ${workspaceLabel}`
    }
  }, [route, selectedBrand?.brand_name, settings?.workspace_name])

  useEffect(() => {
    applyThemePreference(themePreference)

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handleMediaChange = () => {
      if (getStoredThemePreference() === 'system') {
        applyThemePreference('system')
      }
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'color-scheme') {
        const next = getStoredThemePreference()
        setThemePreference(next)
        applyThemePreference(next)
      }
    }

    mediaQuery.addEventListener('change', handleMediaChange)
    window.addEventListener('storage', handleStorage)
    return () => {
      mediaQuery.removeEventListener('change', handleMediaChange)
      window.removeEventListener('storage', handleStorage)
    }
  }, [themePreference])

  const activeSection: AdminSection =
    route.kind === 'global' ? route.section : 'brands'
  const activeBrandSection: BrandSection =
    route.kind === 'brand'
      ? route.section
      : route.kind === 'brand-automation-edit'
        ? 'brand-automations'
        : route.kind === 'brand-campaign-new'
          ? 'brand-campaigns'
          : route.kind === 'list' || route.kind === 'list-settings'
            ? 'brand-lists'
            : 'brand-overview'

  function handleNavigateGlobal(section: AdminSection) {
    setSelectedBrand(null)
    navigate({ kind: 'global', section })
  }

  function handleSelectBrand(brand: Brand) {
    setSelectedBrand(brand)
    navigate({
      kind: 'brand',
      brandId: brand.id,
      section: 'brand-overview',
    })
  }

  function handleNavigateBrand(section: BrandSection) {
    if (
      route.kind === 'brand' ||
      route.kind === 'brand-campaign-new' ||
      route.kind === 'brand-automation-edit' ||
      route.kind === 'list' ||
      route.kind === 'list-settings'
    ) {
      navigate({ kind: 'brand', brandId: route.brandId, section })
    } else if (selectedBrand) {
      navigate({ kind: 'brand', brandId: selectedBrand.id, section })
    }
  }

  function handleSelectList(list: BrandList) {
    navigate({
      kind: 'list',
      brandId: list.brand_id,
      listId: list.id,
      tab: 'subscribers',
    })
  }

  function handleListTabChange(tab: ListTab) {
    if (route.kind === 'list') {
      navigate({
        kind: 'list',
        brandId: route.brandId,
        listId: route.listId,
        tab,
      })
    }
  }

  function handleExitBrand() {
    setSelectedBrand(null)
    navigate({ kind: 'global', section: 'brands' })
  }

  function handleQuickAddUser() {
    setSelectedBrand(null)
    navigate({ kind: 'global', section: 'users' })
    setCreateUserSignal((prev) => prev + 1)
  }

  const brandInContext = route.kind === 'global' ? null : selectedBrand

  return (
    <TooltipProvider>
      <a
        href="#main-content"
        className="skip-link fixed top-3 left-3 z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow"
      >
        Skip to main content
      </a>

      <SidebarProvider>
        <AdminSidebar
          activeSection={activeSection}
          onNavigate={handleNavigateGlobal}
          selectedBrand={brandInContext}
          activeBrandSection={activeBrandSection}
          onNavigateBrand={handleNavigateBrand}
          onExitBrand={handleExitBrand}
          workspaceName={settings?.workspace_name ?? 'Inboxy Cloud'}
          apiOnline={apiOnline}
        />

        <SidebarInset>
          <SiteHeader
            activeSection={activeSection}
            selectedBrand={brandInContext}
            activeBrandSection={activeBrandSection}
            onExitBrand={handleExitBrand}
            apiOnline={apiOnline}
            maintenanceMode={settings?.maintenance_mode ?? false}
            themePreference={themePreference}
            onThemeChange={setThemePreference}
            onQuickAddUser={handleQuickAddUser}
          />

          <main id="main-content" tabIndex={-1} className="flex-1 p-4 md:p-6">
            {route.kind === 'brand-automation-edit' ? (
              resolvingBrand || !selectedBrand ? (
                <div className="space-y-4">
                  <Skeleton className="h-8 w-56" />
                  <Skeleton className="h-[520px] w-full rounded-xl" />
                </div>
              ) : (
                <AutomationBuilderPage
                  brand={selectedBrand}
                  automationId={route.automationId}
                  onBackToAutomations={() =>
                    handleNavigateBrand('brand-automations')
                  }
                  onChanged={() => void refreshBootstrapData()}
                />
              )
            ) : route.kind === 'brand-campaign-new' ? (
              resolvingBrand || !selectedBrand ? (
                <div className="space-y-4">
                  <Skeleton className="h-8 w-56" />
                  <Skeleton className="h-[420px] w-full rounded-xl" />
                </div>
              ) : (
                <CreateCampaignPage
                  brand={selectedBrand}
                  onBackToCampaigns={() =>
                    handleNavigateBrand('brand-campaigns')
                  }
                  onOpenLists={() => handleNavigateBrand('brand-lists')}
                  onCreated={() => {
                    handleNavigateBrand('brand-campaigns')
                    void refreshBootstrapData()
                  }}
                />
              )
            ) : route.kind === 'list-settings' ? (
              <ListSettingsPage
                brandId={route.brandId}
                listId={route.listId}
                onBackToList={() =>
                  navigate({
                    kind: 'list',
                    brandId: route.brandId,
                    listId: route.listId,
                    tab: 'subscribers',
                  })
                }
                onDataChanged={() => void refreshBootstrapData()}
              />
            ) : route.kind === 'list' ? (
              <ListDetailPage
                brandId={route.brandId}
                listId={route.listId}
                activeTab={route.tab}
                onTabChange={handleListTabChange}
                onOpenSettings={() =>
                  navigate({
                    kind: 'list-settings',
                    brandId: route.brandId,
                    listId: route.listId,
                  })
                }
                onBackToLists={() =>
                  navigate({
                    kind: 'brand',
                    brandId: route.brandId,
                    section: 'brand-lists',
                  })
                }
                onDataChanged={() => void refreshBootstrapData()}
              />
            ) : route.kind === 'brand' ? (
              resolvingBrand || !selectedBrand ? (
                <Card>
                  <CardHeader>
                    <Skeleton className="h-6 w-48" />
                    <Skeleton className="h-4 w-72" />
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Skeleton className="h-24 w-full" />
                    <Skeleton className="h-48 w-full" />
                  </CardContent>
                </Card>
              ) : (
                <BrandDashboardPage
                  brand={selectedBrand}
                  activeSection={activeBrandSection}
                  onNavigateSection={handleNavigateBrand}
                  onCreateCampaign={() =>
                    navigate({
                      kind: 'brand-campaign-new',
                      brandId: selectedBrand.id,
                    })
                  }
                  onOpenAutomationBuilder={(automationId) =>
                    navigate({
                      kind: 'brand-automation-edit',
                      brandId: selectedBrand.id,
                      automationId,
                    })
                  }
                  onSelectList={handleSelectList}
                  onBrandUpdated={(updated) => {
                    setSelectedBrand(updated)
                    void refreshBootstrapData()
                  }}
                />
              )
            ) : (
              <>
                {activeSection === 'overview' && (
                  <OverviewPage
                    overview={overview}
                    loading={overviewLoading}
                    error={overviewError}
                    onNavigateUsers={() => handleNavigateGlobal('users')}
                    onNavigateActivity={() => handleNavigateGlobal('activity')}
                    onRetry={() => void refreshBootstrapData()}
                  />
                )}

                {activeSection === 'brands' && (
                  <BrandsPage
                    onSelectBrand={handleSelectBrand}
                    onDataChanged={() => void refreshBootstrapData()}
                  />
                )}

                {activeSection === 'users' && (
                  <UsersPage
                    createDialogTriggerCount={createUserSignal}
                    onDataChanged={() => void refreshBootstrapData()}
                  />
                )}

                {activeSection === 'activity' && <ActivityPage />}

                {activeSection === 'settings' && (
                  <SettingsPage
                    settings={settings}
                    loading={settingsLoading}
                    themePreference={themePreference}
                    onThemeChange={setThemePreference}
                    onSettingsSaved={(updated) => {
                      setSettings(updated)
                      void refreshBootstrapData()
                    }}
                  />
                )}

                {activeSection === 'system-settings' && (
                  <SystemSettingsPage
                    onDataChanged={() => void refreshBootstrapData()}
                  />
                )}

                {activeSection === 'smtp-servers' && (
                  <SmtpServersPage
                    onDataChanged={() => void refreshBootstrapData()}
                  />
                )}
              </>
            )}
          </main>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}

export default App
