import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';

const REPO_OWNER = 'RavinLabs';
const REPO_NAME = 'InvariaGate';
const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
const API_URL = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`;
const CACHE_KEY = `gh_stars_${REPO_OWNER}_${REPO_NAME}`;

function formatStars(n: number): string {
  if (n >= 1000) {
    return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return n.toLocaleString();
}

interface GitHubStarButtonProps {
  variant?: 'nav' | 'hero' | 'footer';
  className?: string;
}

/**
 * Full GitHub button with real-time stargazer count fetched from the GitHub REST API.
 * Links directly to https://github.com/RavinLabs/InvariaGate.
 * Never fabricates a fake count—if offline or rate-limited, hides the count gracefully.
 */
export const GitHubStarButton: React.FC<GitHubStarButtonProps> = ({
  variant = 'nav',
  className = '',
}) => {
  const [stars, setStars] = useState<number | null>(() => {
    try {
      const cached = sessionStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { count: number; ts: number };
        if (typeof parsed.count === 'number' && Date.now() - parsed.ts < 5 * 60 * 1000) {
          return parsed.count;
        }
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const [loading, setLoading] = useState(stars === null);

  useEffect(() => {
    let active = true;

    const loadStars = async () => {
      try {
        const res = await fetch(API_URL, {
          headers: { Accept: 'application/vnd.github+json' },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { stargazers_count?: number };
        if (active && typeof data.stargazers_count === 'number') {
          setStars(data.stargazers_count);
          try {
            sessionStorage.setItem(
              CACHE_KEY,
              JSON.stringify({ count: data.stargazers_count, ts: Date.now() })
            );
          } catch {
            // ignore storage errors
          }
        }
      } catch {
        // Keep null if offline / private / rate-limited — never show a fake number
      } finally {
        if (active) setLoading(false);
      }
    };

    loadStars();
    return () => {
      active = false;
    };
  }, []);

  const sizeStyles =
    variant === 'hero'
      ? 'h-11 px-5 text-xs rounded-full'
      : variant === 'footer'
        ? 'h-9 px-3.5 text-xs rounded-xl'
        : 'h-9 px-3 text-xs rounded-xl';

  return (
    <a
      href={REPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Star ${REPO_OWNER}/${REPO_NAME} on GitHub`}
      className={`group inline-flex items-center gap-2 border border-white/15 bg-white/[0.04] font-medium text-slate-200 backdrop-blur-md transition hover:border-emerald-400/45 hover:bg-white/[0.08] hover:text-white ${sizeStyles} ${className}`}
    >
      {/* Full crisp GitHub Octocat mark */}
      <svg
        viewBox="0 0 24 24"
        fill="currentColor"
        className="h-4 w-4 shrink-0 text-white transition group-hover:text-emerald-300"
        aria-hidden="true"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
        />
      </svg>

      <span className={variant === 'nav' ? 'hidden sm:inline' : ''}>
        {variant === 'hero' ? 'Star on GitHub' : 'GitHub'}
      </span>

      {(loading || stars !== null) && (
        <span className="ml-0.5 inline-flex items-center gap-1 border-l border-white/15 pl-2 font-mono text-[11px] text-amber-200">
          <Star className="h-3 w-3 fill-amber-300/80 text-amber-300 transition group-hover:scale-110" />
          {loading ? (
            <span className="inline-block h-2.5 w-4 animate-pulse rounded bg-white/15" />
          ) : (
            <span>{formatStars(stars ?? 0)}</span>
          )}
        </span>
      )}
    </a>
  );
};
