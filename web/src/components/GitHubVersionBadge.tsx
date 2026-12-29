import React, { useEffect, useState } from 'react';

const REPO_OWNER = 'RavinLabs';
const REPO_NAME = 'InvariaGate';
const RELEASES_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const CACHE_KEY = `gh_latest_version_${REPO_OWNER}_${REPO_NAME}`;

const FALLBACK_VERSION = `v${__APP_VERSION__.replace(/^v/i, '')}`;

function normalizeVersion(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return FALLBACK_VERSION;
  return trimmed.startsWith('v') || trimmed.startsWith('V')
    ? `v${trimmed.slice(1)}`
    : `v${trimmed}`;
}

/**
 * Displays the live latest GitHub release version for RavinLabs/InvariaGate.
 * Uses the build-time root package.json version as the immediate fallback when
 * offline or rate-limited, and updates automatically whenever a new release
 * is published on GitHub.
 */
export const GitHubVersionBadge: React.FC = () => {
  const [version, setVersion] = useState<string>(() => {
    try {
      const cached = sessionStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { tag: string; ts: number };
        if (typeof parsed.tag === 'string' && Date.now() - parsed.ts < 5 * 60 * 1000) {
          return normalizeVersion(parsed.tag);
        }
      }
    } catch {
      // ignore storage errors
    }
    return FALLBACK_VERSION;
  });

  useEffect(() => {
    let active = true;

    const loadLatestRelease = async () => {
      try {
        const res = await fetch(API_URL, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { tag_name?: string };
        if (active && typeof data.tag_name === 'string' && data.tag_name.trim()) {
          const normalized = normalizeVersion(data.tag_name);
          setVersion(normalized);
          try {
            sessionStorage.setItem(
              CACHE_KEY,
              JSON.stringify({ tag: normalized, ts: Date.now() })
            );
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // Keep build-time fallback version when offline or rate-limited
      }
    };

    loadLatestRelease();
    return () => {
      active = false;
    };
  }, []);

  return (
    <a
      href={RELEASES_URL}
      target="_blank"
      rel="noopener noreferrer"
      title={`Latest release: ${version}`}
      className="hidden rounded-full border border-emerald-400/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-emerald-300 transition hover:border-emerald-300/60 hover:bg-emerald-500/20 sm:inline-block"
    >
      {version}
    </a>
  );
};
