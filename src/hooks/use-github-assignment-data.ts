import { useCallback, useEffect, useState } from "react"
import {
  fetchAssignmentBundle,
  fetchProxyConfig,
  type AssignmentBundle,
  type GithubFetchError,
} from "@/lib/github-data"

export type LoadState = "loading" | "ready" | "error" | "unconfigured"

export type UseGithubAssignmentData = {
  state: LoadState
  bundle: AssignmentBundle | null
  error: GithubFetchError | string | null
  lastFetchedAt: Date | null
  refresh: () => void
}

export function useGithubAssignmentData(): UseGithubAssignmentData {
  const [state, setState] = useState<LoadState>("loading")
  const [bundle, setBundle] = useState<AssignmentBundle | null>(null)
  const [error, setError] = useState<GithubFetchError | string | null>(null)
  const [lastFetchedAt, setLastFetchedAt] = useState<Date | null>(null)
  const [nonce, setNonce] = useState(0)

  const refresh = useCallback(() => {
    setNonce((n) => n + 1)
  }, [])

  useEffect(() => {
    let cancelled = false
    // Move the "loading" state out of the effect to avoid a synchronous
    // setState in the same render that just queued this effect.
    queueMicrotask(() => {
      if (cancelled) return
      setState((prev) => (prev === "ready" ? prev : "loading"))
    })
    fetchProxyConfig()
      .then(({ configured }) => {
        if (cancelled) return
        if (!configured) {
          setState("unconfigured")
          setError(
            "Server belum dikonfigurasi untuk GitHub. Set GITHUB_TOKEN, GITHUB_OWNER, GITHUB_REPO di server .env."
          )
          return
        }
        return fetchAssignmentBundle().then((b) => {
          if (cancelled) return
          setBundle(b)
          setError(null)
          setLastFetchedAt(new Date())
          setState("ready")
        })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setState("error")
        setError(
          (err as GithubFetchError) ??
            (err instanceof Error ? err.message : String(err))
        )
      })
    return () => {
      cancelled = true
    }
  }, [nonce])

  return { state, bundle, error, lastFetchedAt, refresh }
}
