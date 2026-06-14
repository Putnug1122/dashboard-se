import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { store, useStore } from '@/lib/store'

type OpenProps = { open: boolean; onOpenChange: (b: boolean) => void }
export function SettingsDialog({ open, onOpenChange }: OpenProps) {
  const settings = useStore((s) => s.settings)
  const [pct, setPct] = useState((settings.dailyPct * 100).toString())
  const [start, setStart] = useState(settings.censusStart)
  const [end, setEnd] = useState(settings.censusEnd)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Setelan Dashboard</DialogTitle>
          <DialogDescription>
            Atur target harian PPL dan periode sensus. Perubahan tersimpan otomatis.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="pct">Target harian per PPL (%)</Label>
            <Input
              id="pct"
              type="number"
              min={0}
              max={100}
              step={0.1}
              value={pct}
              onChange={(e) => setPct(e.target.value)}
            />
            <p className="text-muted-foreground text-xs">
              Contoh: 1.5 berarti setiap PPL diharapkan menyelesaikan 1,5% dari
              total targetnya per hari.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="start">Mulai sensus</Label>
              <Input
                id="start"
                type="date"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="end">Akhir sensus</Label>
              <Input
                id="end"
                type="date"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            onClick={() => {
              const v = Number(pct)
              if (Number.isFinite(v) && v >= 0 && v <= 100) {
                store.setDailyPct(v / 100)
              }
              onOpenChange(false)
            }}
          >
            Simpan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
