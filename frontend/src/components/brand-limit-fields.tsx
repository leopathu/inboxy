import { useId } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { SendingLimitType } from '@/lib/api'

const MONTH_DAYS = Array.from({ length: 31 }, (_, idx) => idx + 1)

interface BrandLimitFieldsProps {
  limitType: SendingLimitType
  sendingLimit: number | null
  resetDayOfMonth: number | null
  onChange: (next: {
    sending_limit_type: SendingLimitType
    sending_limit: number | null
    reset_day_of_month: number | null
  }) => void
}

export function BrandLimitFields({
  limitType,
  sendingLimit,
  resetDayOfMonth,
  onChange,
}: BrandLimitFieldsProps) {
  const limitInputId = useId()
  const resetDaySelectId = useId()

  function handleModeSelect(nextType: SendingLimitType) {
    onChange({
      sending_limit_type: nextType,
      sending_limit:
        nextType === 'no_limit'
          ? null
          : sendingLimit ?? (nextType === 'daily' ? 5000 : 100000),
      reset_day_of_month:
        nextType === 'monthly' ? resetDayOfMonth ?? 1 : null,
    })
  }

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">Sending Limit</p>
        <p className="text-xs text-muted-foreground">
          Choose whether this brand sends without quotas or enforces a daily or monthly cap.
        </p>
      </div>

      <div
        role="group"
        aria-label="Sending limit mode"
        className="grid grid-cols-3 gap-2"
      >
        {(
          [
            { id: 'no_limit', label: 'No limit' },
            { id: 'daily', label: 'Daily Limit' },
            { id: 'monthly', label: 'Monthly Limit' },
          ] as const
        ).map((option) => {
          const active = limitType === option.id
          return (
            <Button
              key={option.id}
              type="button"
              variant={active ? 'default' : 'outline'}
              aria-pressed={active}
              onClick={() => handleModeSelect(option.id)}
              className="w-full"
            >
              {option.label}
            </Button>
          )
        })}
      </div>

      {limitType !== 'no_limit' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={limitInputId}>Limit</Label>
            <Input
              id={limitInputId}
              type="number"
              min={1}
              max={100000000}
              required
              value={sendingLimit ?? ''}
              onChange={(e) =>
                onChange({
                  sending_limit_type: limitType,
                  sending_limit: e.target.value ? Number(e.target.value) : null,
                  reset_day_of_month: resetDayOfMonth,
                })
              }
              placeholder={limitType === 'daily' ? '5000' : '100000'}
            />
          </div>

          {limitType === 'monthly' && (
            <div className="space-y-1.5">
              <Label htmlFor={resetDaySelectId}>
                Reset limit on which day of the month
              </Label>
              <Select
                value={String(resetDayOfMonth ?? 1)}
                onValueChange={(value) => {
                  if (value) {
                    onChange({
                      sending_limit_type: limitType,
                      sending_limit: sendingLimit,
                      reset_day_of_month: Number(value),
                    })
                  }
                }}
              >
                <SelectTrigger id={resetDaySelectId} className="w-full">
                  <SelectValue placeholder="Select day of month" />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_DAYS.map((day) => (
                    <SelectItem key={day} value={String(day)}>
                      Day {day} of each month
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
