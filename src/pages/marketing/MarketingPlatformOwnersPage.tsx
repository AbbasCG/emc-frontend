import DashboardPageShell from '@/components/ui/DashboardPageShell'
import MarketingTabs from '@/components/marketingContent/MarketingTabs'
import PlatformOwnersPanel from '@/components/marketingContent/PlatformOwnersPanel'

/**
 * «صلاحيات المنصات» (/dashboard/marketing/planner/platform-owners): who writes, schedules and logs the publishing of each platform,
 * and who covers inside a delegation window. Its tab shows only for `can.managePlatformOwners`; the API decides who may read and
 * who may write (GET / PUT /marketing/content/platform-owners).
 */
export default function MarketingPlatformOwnersPage() {
  return (
    <DashboardPageShell
      title="صلاحيات المنصات"
      description="مسؤول كل منصة يكتب نصها ويجدولها ويسجّل نشرها؛ البديل يغطي داخل نافذة التفويض فقط."
      density="compact"
      tabs={<MarketingTabs />}
    >
      <PlatformOwnersPanel />
    </DashboardPageShell>
  )
}
