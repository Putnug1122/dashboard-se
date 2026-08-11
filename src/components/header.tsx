import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Menu, MapPinned, Moon, Sun } from "lucide-react"
import { Sidebar } from "./sidebar"

type View =
  | "overview"
  | `kec:${string}`
  | "petunjuk"
  | "progres-fasih"
  | "anomali"
  | "anomali-provinsi"
  | "anomali-pertanian"
  | "anomali-ketenagakerjaan"

type Props = {
  current: View
  onNavigate: (v: View) => void
}

export function Header({ current, onNavigate }: Props) {
  const [openMobile, setOpenMobile] = useState(false)

  const title =
    current === "overview"
      ? "Ringkasan Kabupaten"
      : current === "petunjuk"
        ? "Petunjuk"
        : current === "progres-fasih"
          ? "Progres FASIH"
          : current === "anomali"
            ? "Anomali Data"
            : current === "anomali-provinsi"
              ? "Anomali Provinsi"
              : current === "anomali-pertanian"
                ? "Anomali Pertanian"
                : current === "anomali-ketenagakerjaan"
                  ? "Anomali Ketenagakerjaan"
                  : `Kecamatan ${current.slice(4)}`

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b bg-background px-4">
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="icon-sm"
          className="md:hidden"
          onClick={() => setOpenMobile(true)}
        >
          <Menu />
        </Button>
        <div className="flex items-center gap-2">
          <div className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground md:hidden">
            <MapPinned className="size-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold">SE 2026 Lebong</div>
            <div className="text-[11px] text-muted-foreground">{title}</div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1">
        <ThemeToggle />
      </div>

      {openMobile && (
        <div
          className="fixed inset-0 z-40 md:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="absolute inset-0 bg-black/40"
            onClick={() => setOpenMobile(false)}
          />
          <div className="relative z-50 flex h-full w-72 flex-col bg-background">
            <Sidebar
              current={current}
              onNavigate={(v) => {
                onNavigate(v)
                setOpenMobile(false)
              }}
              variant="drawer"
            />
            <Button
              variant="ghost"
              size="sm"
              className="absolute top-2 right-2 md:hidden"
              onClick={() => setOpenMobile(false)}
            >
              Tutup
            </Button>
          </div>
        </div>
      )}
    </header>
  )
}

function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">(
    () =>
      (typeof document !== "undefined" &&
        document.documentElement.classList.contains("dark") &&
        "dark") ||
      "light"
  )
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark"
    setTheme(next)
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", next === "dark")
    }
  }
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      onClick={toggle}
      aria-label="Toggle theme"
    >
      {theme === "dark" ? <Sun /> : <Moon />}
    </Button>
  )
}
