export type RegionName = {
  kdprov: string
  kdkab: string
  kdkec: string
  kddesa: string
  kdsls: string
  kdsubsls: string
  nmprov: string
  nmkab: string
  nmkec: string
  nmdesa: string
  nmsls: string
  nmsubsls: string
  code: string
}

function splitCsvLine(line: string): string[] {
  const out: string[] = []
  let cur = ""
  let inQuote = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (inQuote) {
      if (c === '"' && line[i + 1] === '"') {
        cur += '"'
        i++
      } else if (c === '"') {
        inQuote = false
      } else {
        cur += c
      }
    } else if (c === '"') {
      inQuote = true
    } else if (c === ",") {
      out.push(cur)
      cur = ""
    } else {
      cur += c
    }
  }
  out.push(cur)
  return out
}

export function parseRegionCsv(csv: string): Map<string, RegionName> {
  const map = new Map<string, RegionName>()
  const lines = csv.split(/\r?\n/).filter((l) => l.length > 0)
  if (lines.length === 0) return map
  const header = splitCsvLine(lines[0])
  const idx = (k: string) => header.indexOf(k)
  const cols = {
    kdprov: idx("kdprov"),
    kdkab: idx("kdkab"),
    kdkec: idx("kdkec"),
    kddesa: idx("kddesa"),
    kdsls: idx("kdsls"),
    kdsubsls: idx("kdsubsls"),
    nmprov: idx("nmprov"),
    nmkab: idx("nmkab"),
    nmkec: idx("nmkec"),
    nmdesa: idx("nmdesa"),
    nmsls: idx("nmsls"),
    nmsubsls: idx("nmsubsls"),
    code: idx("idsubsls_25_2"),
  }
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i])
    const code = cells[cols.code]
    if (!code) continue
    map.set(code, {
      kdprov: cells[cols.kdprov] ?? "",
      kdkab: cells[cols.kdkab] ?? "",
      kdkec: cells[cols.kdkec] ?? "",
      kddesa: cells[cols.kddesa] ?? "",
      kdsls: cells[cols.kdsls] ?? "",
      kdsubsls: cells[cols.kdsubsls] ?? "",
      nmprov: cells[cols.nmprov] ?? "",
      nmkab: cells[cols.nmkab] ?? "",
      nmkec: cells[cols.nmkec] ?? "",
      nmdesa: cells[cols.nmdesa] ?? "",
      nmsls: cells[cols.nmsls] ?? "",
      nmsubsls: cells[cols.nmsubsls] ?? "",
      code,
    })
  }
  return map
}
