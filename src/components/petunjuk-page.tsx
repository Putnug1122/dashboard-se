import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'

export function PetunjukPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Petunjuk Penggunaan</h1>
        <p className="text-muted-foreground text-sm">
          Panduan singkat untuk operator, PML, dan PPL saat menggunakan dashboard.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Tujuan</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-sm leading-relaxed">
            Dashboard ini menggantikan spreadsheet alokasi petugas SE 2026 untuk
            Kabupaten Lebong. Data struktur (kecamatan, PML, PPL, target) dimuat
            otomatis; yang perlu Anda lakukan hanya <span className="text-foreground font-medium">mengisi realisasi harian</span>.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Target Harian</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-sm leading-relaxed">
            Setiap PPL diharapkan menyelesaikan{' '}
            <span className="text-foreground font-medium">1,5%</span> dari total
            target FASIH-nya per hari. Angka target harian dihitung otomatis di
            header kecamatan dan dapat diubah di menu{' '}
            <span className="text-foreground font-medium">Setelan</span>.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-1">
            <CardTitle className="text-base">Cara Input Harian</CardTitle>
          </CardHeader>
          <CardContent className="text-sm leading-relaxed">
            <ol className="text-muted-foreground list-decimal space-y-1 pl-5">
              <li>
                Buka <span className="text-foreground font-medium">Ringkasan</span>,
                klik tombol <span className="text-foreground font-medium">Buka →</span> pada
                kecamatan Anda.
              </li>
              <li>
                Pilih tab <span className="text-foreground font-medium">Input Harian</span>.
              </li>
              <li>
                Pilih <span className="text-foreground font-medium">tanggal</span> di
                dropdown (tidak perlu scroll 77 baris lagi).
              </li>
              <li>
                Masukkan jumlah FASIH yang selesai hari itu untuk tiap PPL, lalu
                klik <span className="text-foreground font-medium">Simpan</span>.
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
              <li><span className="mr-2">✅</span><span className="font-medium">Selesai</span> — 100% atau lebih</li>
              <li><span className="mr-2">🔄</span><span className="font-medium">Hampir</span> — 75% – 99%</li>
              <li><span className="mr-2">🟡</span><span className="font-medium">Setengah</span> — 50% – 74%</li>
              <li><span className="mr-2">🔵</span><span className="font-medium">Berjalan</span> — 1% – 49%</li>
              <li><span className="mr-2">⚪</span><span className="font-medium">Belum</span> — 0%</li>
            </ul>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-1">
          <CardTitle className="text-base">Penyimpanan</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-2 text-sm leading-relaxed">
          <p>
            Saat ini data tersimpan di{' '}
            <span className="text-foreground font-medium">localStorage</span> browser
            (tidak hilang saat refresh, tidak terkirim ke server). Tombol{' '}
            <span className="text-foreground font-medium">Reset data</span> akan
            menghapus semua log, tetapi struktur awal tetap dipertahankan.
          </p>
          <Separator />
          <p>
            Integrasi ke database (Supabase / Postgres) akan ditambahkan pada
            iterasi berikutnya.
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
