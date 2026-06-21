import { Router } from "express"
import { z } from "zod"

/**
 * Proxies a subset of the GitHub Contents API to keep the access token
 * server-side. The browser only ever talks to our own API, so the token
 * never appears in the client bundle.
 *
 * Env vars (server-side, NOT prefixed with VITE_):
 *   GITHUB_TOKEN   - Personal Access Token with `contents:read` on the
 *                    target repo. Required.
 *   GITHUB_OWNER   - GitHub user/org that owns the repo. Required.
 *   GITHUB_REPO    - Repository name. Required.
 *   GITHUB_BRANCH  - Branch or tag. Defaults to "main".
 *
 * GET /api/fasih/github?file=progress|pencacah|pengawas
 *   Returns the JSON file body, the upstream Last-Modified header as
 *   `X-Source-Last-Modified`, and the file sha as `X-Source-Sha`.
 *
 * GET /api/fasih/github/config
 *   Returns whether the proxy is configured (does NOT leak the token).
 */

const allowedFiles = ["progress", "pencacah", "pengawas"] as const
type AllowedFile = (typeof allowedFiles)[number]

const FILE_PATHS: Record<AllowedFile, string> = {
  progress: "data/progress.json",
  pencacah: "data/raw/pencacah.json",
  pengawas: "data/raw/pengawas.json",
}

function readConfig() {
  const token = process.env.GITHUB_TOKEN
  const owner = process.env.GITHUB_OWNER
  const repo = process.env.GITHUB_REPO
  const branch = process.env.GITHUB_BRANCH ?? "main"
  return { token, owner, repo, branch }
}

export function isGithubConfigured(): boolean {
  const c = readConfig()
  return Boolean(c.token && c.owner && c.repo)
}

export const fasihGitHubRouter = Router()

fasihGitHubRouter.get("/config", (_req, res) => {
  res.json({ configured: isGithubConfigured() })
})

const fileQuerySchema = z.object({
  file: z.enum(allowedFiles),
})

fasihGitHubRouter.get("/", async (req, res, next) => {
  try {
    const parsed = fileQuerySchema.safeParse(req.query)
    if (!parsed.success) {
      return res.status(400).json({
        error: "Invalid file. Expected one of: " + allowedFiles.join(", "),
      })
    }
    const { file } = parsed.data
    const { token, owner, repo, branch } = readConfig()
    if (!token || !owner || !repo) {
      return res.status(503).json({
        error:
          "Server is missing GITHUB_TOKEN / GITHUB_OWNER / GITHUB_REPO. See .env.example.",
      })
    }

    const path = FILE_PATHS[file]
    const url = `https://api.github.com/repos/${encodeURIComponent(
      owner
    )}/${encodeURIComponent(repo)}/contents/${encodeURIComponent(
      path
    )}?ref=${encodeURIComponent(branch)}`

    const upstream = await fetch(url, {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "dashboard-se-fasih-proxy",
      },
    })

    if (!upstream.ok) {
      let message = upstream.statusText
      try {
        const body = (await upstream.json()) as { message?: string }
        if (body?.message) message = body.message
      } catch {
        // body wasn't JSON; ignore
      }
      return res.status(upstream.status === 404 ? 404 : 502).json({
        error: `GitHub returned ${upstream.status}: ${message}`,
      })
    }

    const body = (await upstream.json()) as {
      content?: string
      encoding?: string
      sha?: string
    }
    if (!body.content || body.encoding !== "base64") {
      return res
        .status(502)
        .json({ error: "Unexpected response encoding from GitHub" })
    }

    // Forward provenance headers to the client so it can show a "last
    // updated" timestamp and detect changes between fetches.
    const lastModified =
      upstream.headers.get("Last-Modified") ??
      upstream.headers.get("GitHub-Content-Last-Modified")
    if (lastModified) res.setHeader("X-Source-Last-Modified", lastModified)
    if (body.sha) res.setHeader("X-Source-Sha", body.sha)
    res.setHeader("Cache-Control", "private, max-age=0, must-revalidate")

    // Decode base64 and re-emit as plain JSON so the browser can parse
    // it with response.json() without an extra base64 step.
    const cleaned = body.content.replace(/\s+/g, "")
    const json = Buffer.from(cleaned, "base64").toString("utf-8")
    res.type("application/json").send(json)
    return
  } catch (err) {
    next(err)
  }
})
