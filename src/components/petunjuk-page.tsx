import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

export function PetunjukPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Petunjuk Penggunaan
        </h1>
        <p className="text-sm text-muted-foreground">
          Panduan singkat untuk operator, PML, dan PPL saat menggunakan
          dashboard.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Tujuan</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            Dashboard ini menggantikan spreadsheet alokasi petugas SE 2026 untuk
            Kabupaten Lebong. Data struktur (kecamatan, PML, PPL, target) dimuat
            otomatis; yang perlu Anda lakukan hanya{" "}
            <span className="font-medium text-foreground">
              mengisi realisasi harian
            </span>
            .
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Target Harian</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed text-muted-foreground">
            Setiap PPL diharapkan menyelesaikan{" "}
            <span className="font-medium text-foreground">1,5%</span> dari total
            target FASIH-nya per hari. Angka target harian dihitung otomatis di
            header setiap kecamatan.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Cara Input Harian</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed">
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>
                Buka{" "}
                <span className="font-medium text-foreground">Ringkasan</span>,
                klik tombol{" "}
                <span className="font-medium text-foreground">Buka →</span> pada
                kecamatan Anda.
              </li>
              <li>
                Pilih tab{" "}
                <span className="font-medium text-foreground">
                  Input Harian
                </span>
                .
              </li>
              <li>
                Pilih{" "}
                <span className="font-medium text-foreground">tanggal</span> di
                kalender (hanya 15 Juni – 31 Agustus 2026 yang dapat dipilih).
              </li>
              <li>
                Masukkan jumlah FASIH yang selesai hari itu untuk tiap PPL, lalu
                klik <span className="font-medium text-foreground">Simpan</span>
                .
              </li>
            </ol>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Keterangan Status</CardTitle>
          </CardHeader>
          <CardContent className="text-sm">
            <ul className="space-y-1.5">
              <li>
                <span className="mr-2">✅</span>
                <span className="font-medium">Selesai</span> — 100% atau lebih
              </li>
              <li>
                <span className="mr-2">🔄</span>
                <span className="font-medium">Hampir</span> — 75% – 99%
              </li>
              <li>
                <span className="mr-2">🟡</span>
                <span className="font-medium">Setengah</span> — 50% – 74%
              </li>
              <li>
                <span className="mr-2">🔵</span>
                <span className="font-medium">Berjalan</span> — 1% – 49%
              </li>
              <li>
                <span className="mr-2">⚪</span>
                <span className="font-medium">Belum</span> — 0%
              </li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-base">Penyimpanan</CardTitle>
        </CardHeader>
        <CardContent className="text-sm leading-relaxed text-muted-foreground">
          <p>
            Data struktur (kecamatan, PML, PPL, target) dan log realisasi harian
            tersimpan di database{" "}
            <span className="font-medium text-foreground">PostgreSQL</span>.
            Struktur dapat diperbarui dengan menjalankan{" "}
            <code className="rounded bg-muted px-1 py-0.5 text-[12px] text-foreground">
              pnpm db:seed
            </code>{" "}
            (idempotent).
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
