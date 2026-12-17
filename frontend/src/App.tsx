import { useCallback, useEffect, useState } from 'react'

import { AdminSidebar } from '@/components/admin-sidebar'
import { AiCopilotDrawer } from '@/components/ai-copilot-drawer'
import { SiteHeader } from '@/components/site-header'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  adminApi,
  setStoredAccessToken,
  setUnauthorizedHandler,
  type AuthUser,
  type Brand,
  type BrandList,
  type DashboardOverview,
  type InstallStatusResponse,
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
import { AiAssistantPage } from '@/pages/ai-assistant-page'
import { AiProvidersPage } from '@/pages/ai-providers-page'
import { AutomationBuilderPage } from '@/pages/automation-builder-page'
import { BrandDashboardPage } from '@/pages/brand-dashboard-page'
import { BrandsPage } from '@/pages/brands-page'
import { CampaignReportPage } from '@/pages/campaign-report-page'
import { CreateCampaignPage } from '@/pages/create-campaign-page'
import { InstallWizardPage } from '@/pages/install-wizard-page'
import { ListDetailPage } from '@/pages/list-detail-page'
import { ListSettingsPage } from '@/pages/list-settings-page'
import { LoginPage } from '@/pages/login-page'
import { OverviewPage } from '@/pages/overview-page'
import { PublicSubscribePage } from '@/pages/public-subscribe-page'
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
  'ai-providers': 'AI Providers',
  'ai-assistant': 'AI Copilot',
}

const brandPageTitles: Record<BrandSection, string> = {
  'brand-overview': 'Brand Overview',
  'brand-campaigns': 'Campaigns',
  'brand-templates': 'Templates Library',
  'brand-transactional': 'Transactional API',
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
  const [installStatus, setInstallStatus] =
    useState<InstallStatusResponse | null>(null)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [authChecking, setAuthChecking] = useState(true)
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
  const [copilotOpen, setCopilotOpen] = useState(false)
  const [availableBrands, setAvailableBrands] = useState<Brand[]>([])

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

  // Register 401 handler and resolve active session
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null)
      setSelectedBrand(null)
      navigate({ kind: 'login' }, true)
    })

    let ignore = false
    async function checkAuth() {
      try {
        const statusRes = await adminApi.getInstallStatus().catch(() => null)
        if (!ignore && statusRes) {
          setInstallStatus(statusRes)
          if (!statusRes.installed && route.kind !== 'public-subscribe') {
            navigate({ kind: 'install' }, true)
            setAuthChecking(false)
            return
          }
        }

        const me = await adminApi.getMe()
        if (!ignore) {
          setCurrentUser(me)
          if (me.assigned_brand_id !== null && route.kind === 'global') {
            navigate(
              {
                kind: 'brand',
                brandId: me.assigned_brand_id,
                section: 'brand-overview',
              },
              true
            )
          } else if (route.kind === 'login' || route.kind === 'install') {
            navigate(
              me.assigned_brand_id !== null
                ? {
                    kind: 'brand',
                    brandId: me.assigned_brand_id,
                    section: 'brand-overview',
                  }
                : { kind: 'global', section: 'overview' },
              true
            )
          }
        }
      } catch {
        if (!ignore) {
          setStoredAccessToken(null)
          setCurrentUser(null)
          if (route.kind === 'install') {
            navigate({ kind: 'login' }, true)
          }
        }
      } finally {
        if (!ignore) {
          setAuthChecking(false)
        }
      }
    }
    void checkAuth()
    return () => {
      ignore = true
      setUnauthorizedHandler(null)
    }
  }, [navigate])

  // Resolve brand details when navigating directly or via popstate to /brands/:id/*
  useEffect(() => {
    if (
      !currentUser ||
      route.kind === 'global' ||
      route.kind === 'login' ||
      route.kind === 'install' ||
      route.kind === 'public-subscribe'
    ) {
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
    if (!currentUser) return
    setOverviewLoading(true)
    setSettingsLoading(true)
    setOverviewError(null)
    try {
      const [healthRes, overviewRes, settingsRes, brandsRes] = await Promise.all([
        adminApi.getHealth(),
        adminApi.getOverview(),
        adminApi.getSettings(),
        adminApi.listBrands().catch(() => ({ items: [], total: 0 })),
      ])
      setApiOnline(healthRes.status === 'ok')
      setOverview(overviewRes)
      setSettings(settingsRes)
      setAvailableBrands(brandsRes.items)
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
  }, [currentUser])

  useEffect(() => {
    if (currentUser) {
      void refreshBootstrapData()
    }
  }, [currentUser, refreshBootstrapData])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setCopilotOpen((prev) => !prev)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (route.kind === 'public-subscribe') {
      return
    }
    const appTitle = settings?.workspace_name || installStatus?.app_name || 'Inboxy'
    if (route.kind === 'install' || (installStatus && !installStatus.installed)) {
      document.title = `Setup Wizard | ${appTitle}`
    } else if (!currentUser || route.kind === 'login') {
      document.title = `Sign in | ${appTitle}`
    } else if (route.kind === 'brand-automation-edit') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `Automation Builder | ${brandLabel}`
    } else if (route.kind === 'brand-campaign-new') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `Create Campaign | ${brandLabel}`
    } else if (route.kind === 'brand-campaign-report') {
      const brandLabel = selectedBrand?.brand_name ?? `Brand #${route.brandId}`
      document.title = `Campaign Report | ${brandLabel}`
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
      document.title = `${pageTitles[route.section]} | ${appTitle}`
    }
  }, [
    currentUser,
    installStatus,
    route,
    selectedBrand?.brand_name,
    settings?.workspace_name,
  ])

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
        : route.kind === 'brand-campaign-new' ||
            route.kind === 'brand-campaign-report'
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
      route.kind === 'brand-campaign-report' ||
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

  function handleLogout() {
    void adminApi.logout()
    setCurrentUser(null)
    setSelectedBrand(null)
    navigate({ kind: 'login' }, true)
  }

  function handleLoginSuccess(user: AuthUser) {
    setCurrentUser(user)
    if (user.assigned_brand_id !== null) {
      navigate(
        {
          kind: 'brand',
          brandId: user.assigned_brand_id,
          section: 'brand-overview',
        },
        true
      )
    } else {
      navigate({ kind: 'global', section: 'overview' }, true)
    }
  }

  const brandInContext =
    route.kind === 'global' ||
    route.kind === 'login' ||
    route.kind === 'install' ||
    route.kind === 'public-subscribe'
      ? null
      : selectedBrand

  const activeAppName =
    settings?.workspace_name || installStatus?.app_name || 'Inboxy'
  const activeAppLogo =
    settings?.app_logo || installStatus?.app_logo || '/inboxy-logo.png'

  if (route.kind === 'public-subscribe') {
    return <PublicSubscribePage listId={route.listId} />
  }

  if (authChecking) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-8 w-44" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    )
  }

  if (installStatus && !installStatus.installed) {
    return (
      <InstallWizardPage
        installStatus={installStatus}
        onInstalled={(res) => {
          setInstallStatus((prev) => ({
            ...(prev ?? {
              current_database_dialect: 'postgresql',
              sqlite_default_path: './inboxy_admin.db',
            }),
            installed: true,
            app_name: res.appName,
            app_logo: res.appLogo,
          }))
          setCurrentUser(res.user)
          navigate({ kind: 'global', section: 'overview' }, true)
        }}
      />
    )
  }

  if (!currentUser || route.kind === 'login') {
    return (
      <LoginPage
        appName={activeAppName}
        appLogo={activeAppLogo}
        onLoginSuccess={handleLoginSuccess}
      />
    )
  }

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
          currentUser={currentUser}
          onLogout={handleLogout}
          activeSection={activeSection}
          onNavigate={handleNavigateGlobal}
          selectedBrand={brandInContext}
          activeBrandSection={activeBrandSection}
          onNavigateBrand={handleNavigateBrand}
          onExitBrand={handleExitBrand}
          workspaceName={activeAppName}
          appLogo={activeAppLogo}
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
            onOpenCopilot={() => setCopilotOpen(true)}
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
            ) : route.kind === 'brand-campaign-report' ? (
              resolvingBrand || !selectedBrand ? (
                <div className="space-y-4">
                  <Skeleton className="h-8 w-56" />
                  <Skeleton className="h-[420px] w-full rounded-xl" />
                </div>
              ) : (
                <CampaignReportPage
                  brand={selectedBrand}
                  campaignId={route.campaignId}
                  onBackToCampaigns={() =>
                    handleNavigateBrand('brand-campaigns')
                  }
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
                  onOpenCampaignReport={(campaignId) =>
                    navigate({
                      kind: 'brand-campaign-report',
                      brandId: selectedBrand.id,
                      campaignId,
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

                {activeSection === 'ai-providers' && (
                  <AiProvidersPage
                    onDataChanged={() => void refreshBootstrapData()}
                  />
                )}

                {activeSection === 'ai-assistant' && (
                  <AiAssistantPage
                    selectedBrand={brandInContext}
                    availableBrands={availableBrands}
                    onDataChanged={() => void refreshBootstrapData()}
                  />
                )}
              </>
            )}
          </main>
        </SidebarInset>
      </SidebarProvider>

      <AiCopilotDrawer
        open={copilotOpen}
        onOpenChange={setCopilotOpen}
        selectedBrand={brandInContext}
        availableBrands={availableBrands}
        onDataChanged={() => void refreshBootstrapData()}
      />
    </TooltipProvider>
  )
}

export default App
