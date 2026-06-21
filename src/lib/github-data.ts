/**
 * Client-side loader for the Progres FASIH GitHub-backed data.
 *
 * The actual GitHub token is held server-side by the Express API. The
 * browser never sees it; it only calls our local proxy at
 *   GET /api/fasih/github?file=progress|pencacah|pengawas
 * The proxy holds `GITHUB_TOKEN` in a server-side env var and forwards
 * the request to api.github.com, returning the parsed JSON.
 *
 * Server env vars (see .env.example / server/routes/fasih-github.ts):
 *   GITHUB_TOKEN   - required, PAT with `contents:read` on the repo
 *   GITHUB_OWNER   - required, repo owner
 *   GITHUB_REPO    - required, repo name
 *   GITHUB_BRANCH  - optional, defaults to "main"
 *
 * The bundle's "latest" timestamp comes from the `last_updated` field
 * inside the remote `progress.json` (the source of truth chosen by the
 * data publisher). If the field is missing or unparseable, we fall back
 * to the upstream `Last-Modified` header.
 */

export type GithubProxyConfig = {
  configured: boolean
}

export type GithubFileResult<T> = {
  data: T
  fetchedAt: Date
  lastModified: Date | null
  sha: string | null
}

export type GithubFetchError = {
  file: string
  status: number
  message: string
}

export type ProgressJson = {
  last_updated?: string
  [key: string]: unknown
}
export type PencacahJson = unknown
export type PengawasJson = unknown

type AllowedFile = "progress" | "pencacah" | "pengawas"

const FILES: AllowedFile[] = ["progress", "pencacah", "pengawas"]

function apiBase(): string {
  return import.meta.env.VITE_API_BASE_URL ?? ""
}

export async function fetchProxyConfig(): Promise<GithubProxyConfig> {
  try {
    const res = await fetch(`${apiBase()}/api/fasih/github/config`, {
      headers: { Accept: "application/json" },
    })
    if (!res.ok) return { configured: false }
    const body = (await res.json()) as { configured?: boolean }
    return { configured: Boolean(body.configured) }
  } catch {
    return { configured: false }
  }
}

async function fetchFile<T>(file: AllowedFile): Promise<GithubFileResult<T>> {
  const res = await fetch(`${apiBase()}/api/fasih/github?file=${file}`, {
    headers: { Accept: "application/json" },
  })

  if (!res.ok) {
    let message = res.statusText
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) message = body.error
    } catch {
      // ignore
    }
    throw {
      file,
      status: res.status,
      message,
    } satisfies GithubFetchError
  }

  const data = (await res.json()) as T
  const lastModifiedHeader =
    res.headers.get("X-Source-Last-Modified") ??
    res.headers.get("Last-Modified")
  const lastModified = lastModifiedHeader ? new Date(lastModifiedHeader) : null
  const sha = res.headers.get("X-Source-Sha")
  return {
    data,
    fetchedAt: new Date(),
    lastModified,
    sha: sha ?? null,
  }
}

/**
 * Read `last_updated` from the progress.json body. The remote file uses
 * ISO 8601 with timezone (e.g. "2026-06-21T09:12:12.683887+00:00"), which
 * `new Date()` parses correctly. Returns null if the field is absent or
 * unparseable so callers can fall back to the upstream header time.
 */
function readLastUpdated(progress: ProgressJson): Date | null {
  if (!progress || typeof progress.last_updated !== "string") return null
  const d = new Date(progress.last_updated)
  return Number.isNaN(d.getTime()) ? null : d
}

export type AssignmentBundle = {
  progress: GithubFileResult<ProgressJson>
  pencacah: GithubFileResult<PencacahJson>
  pengawas: GithubFileResult<PengawasJson>
  /** The data publisher's `last_updated` from progress.json (preferred) or the upstream header. */
  latest: Date
  /** When we fetched the bundle from the proxy. */
  fetchedAt: Date
}

export async function fetchAssignmentBundle(): Promise<AssignmentBundle> {
  const [progress, pencacah, pengawas] = await Promise.all(
    FILES.map((f) => fetchFile(f))
  ) as [
    GithubFileResult<ProgressJson>,
    GithubFileResult<PencacahJson>,
    GithubFileResult<PengawasJson>,
  ]
  const fetchedAt = new Date()
  const fromBody = readLastUpdated(progress.data)
  const latest =
    fromBody ??
    progress.lastModified ??
    fetchedAt
  return { progress, pencacah, pengawas, latest, fetchedAt }
}
