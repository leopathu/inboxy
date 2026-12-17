import { AiCopilotPanel } from '@/components/ai-copilot-drawer'
import type { Brand } from '@/lib/api'

interface AiAssistantPageProps {
  selectedBrand: Brand | null
  availableBrands: Brand[]
  onDataChanged: () => void
}

export function AiAssistantPage({
  selectedBrand,
  availableBrands,
  onDataChanged,
}: AiAssistantPageProps) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">AI Management Copilot</h1>
        <p className="text-sm text-muted-foreground">
          Query campaign performance, build segments and lists, draft newsletters, or block domains
          directly through your configured AI model.
        </p>
      </div>

      <AiCopilotPanel
        selectedBrand={selectedBrand}
        availableBrands={availableBrands}
        onDataChanged={onDataChanged}
      />
    </div>
  )
}
