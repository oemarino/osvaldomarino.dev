#!/usr/bin/env python3
"""Rebuild site/blog pages in the Notebook theme.

Run from the repository root:

    python3 build/build_blog.py

Post bodies live in build/posts/<slug>.html (the article header + prose).
Edit those files, then rerun this script.
"""
from __future__ import annotations

import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = ROOT / "site"
POST_DIR = Path(__file__).resolve().parent / "posts"

POSTS = [
    dict(
        slug="hardening-my-homelab",
        title="Hardening my homelab: 9 findings to 0",
        desc="How I took a Greenbone/OpenVAS scan of my homelab server from 9 Medium/Low findings to 0 real findings, with the before/after numbers.",
        tag="Vulnerability management",
        category="hardening",
        result="Result: 9 findings → 0 real issues",
        tags=["Greenbone/OpenVAS", "OpenSSH", "ufw", "nginx", "Docker", "Tailscale"],
        blurb="Greenbone found 6 Medium and 3 Low issues on my server. I fixed or contained every real one and proved the last one is a false positive.",
        date=("2026-10-20", "October 20, 2026"),
    ),
    dict(
        slug="home-soc-with-wazuh",
        title="Building a home SOC with Wazuh",
        desc="A single-node Wazuh 4.14.9 SIEM, an isolated DVWA/Juice Shop attack lab, and what it did and did not detect.",
        tag="Detection & SIEM",
        category="detection",
        result="Result: 3/3 SQLi caught · 0 false matches",
        tags=["Wazuh", "Docker", "DVWA", "OWASP Juice Shop", "MITRE ATT&CK"],
        blurb="I deployed Wazuh, attacked my own isolated lab, and wrote down what the SIEM caught, including the SQL injection it missed.",
        date=("2026-10-20", "October 20, 2026"),
    ),
    dict(
        slug="zero-open-ports-website",
        title="Hosting a hardened website from home with zero open ports",
        desc="How osvaldomarino.dev runs from my homelab in a locked-down nginx container behind a Cloudflare Tunnel, with no port forwards.",
        tag="Secure hosting",
        category="hosting",
        result="Result: 0 / 1,007 IPv4 ports open",
        tags=["Docker", "nginx-unprivileged", "Cloudflare Tunnel", "CSP", "ufw"],
        blurb="This site runs on my homelab server, but my router has no port forward for it. Here's the container, header and tunnel setup.",
        date=("2026-10-20", "October 20, 2026"),
    ),
    dict(
        slug="simulated-attack-incident-report",
        title="Incident report: attacking my own lab and grading my SIEM",
        desc="A controlled, multi-stage web attack against my isolated DVWA/Juice Shop lab, written up as a SOC incident report: what Wazuh caught, including my custom SQLi rule, and what it missed.",
        tag="Incident response",
        category="incident-reports",
        result="Takeaway: custom SQLi rule hit level 12; POST body gap documented",
        tags=["Wazuh", "DVWA", "OWASP Juice Shop", "SQLi", "MITRE ATT&CK"],
        blurb="I ran a controlled recon + SQLi/XSS/LFI attack chain against my isolated lab and wrote it up like a real SOC case, gaps included.",
        date=("2026-10-26", "October 26, 2026"),
    ),
]

NAV = """        <div class="nav-dropdown" id="nav-work-dropdown">
          <button
            type="button"
            class="nav-dropdown__trigger"
            id="nav-work-trigger"
            data-nav-active="true"
            aria-expanded="false"
            aria-haspopup="menu"
            aria-controls="nav-work-menu"
          >
            <span>Work</span>
            <svg class="nav-dropdown__chev" viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M2.5 4.25 6 7.75l3.5-3.5"/>
            </svg>
          </button>
          <div class="nav-dropdown__menu" id="nav-work-menu" role="menu" aria-labelledby="nav-work-trigger" hidden>
            <a class="nav-dropdown__item" role="menuitem" href="/#projects">
              <span class="nav-dropdown__item-title">Projects</span>
              <span class="nav-dropdown__item-sub">Homelab builds &amp; results</span>
            </a>
            <a class="nav-dropdown__item" role="menuitem" href="/#projects">
              <span class="nav-dropdown__item-title">Labs</span>
              <span class="nav-dropdown__item-sub">Wazuh SIEM &amp; attack range</span>
            </a>
            <a class="nav-dropdown__item" role="menuitem" href="/blog/">
              <span class="nav-dropdown__item-title">Write-ups</span>
              <span class="nav-dropdown__item-sub">Full technical archive</span>
            </a>
          </div>
        </div>
        <a href="/#experience">Skills</a>
        <a href="/#about">About</a>
        <a href="/#contact">Contact</a>"""

HEAD = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<meta name="author" content="Osvaldo Marino">
<script src="/js/theme-init.js"></script>
<link rel="stylesheet" href="/css/style.css?v=2">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/favicon.ico" sizes="any">
<link rel="canonical" href="{canonical}">
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="site-header" id="site-header" data-scrolled="false">
  <div class="scroll-progress" aria-hidden="true">
    <span class="scroll-progress__bar" id="scroll-progress-bar"></span>
  </div>
  <div class="site-header__inner">
    <a class="mark" href="/">osvaldomarino.dev</a>
    <div class="header-actions">
      <nav class="nav-desktop" id="nav-desktop" aria-label="Primary">
{nav}
        <span class="nav-desktop__indicator" aria-hidden="true"></span>
      </nav>
      <a class="header-icon-link" href="https://github.com/oemarino" target="_blank" rel="noopener noreferrer" aria-label="GitHub" title="GitHub">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/>
        </svg>
      </a>
      <a class="header-icon-link" href="https://www.linkedin.com/in/omarino1" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn" title="LinkedIn">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
          <path d="M13.6 1H2.4C1.63 1 1 1.63 1 2.4v11.2c0 .77.63 1.4 1.4 1.4h11.2c.77 0 1.4-.63 1.4-1.4V2.4c0-.77-.63-1.4-1.4-1.4ZM5.2 12.8H3.1V6.3h2.1v6.5ZM4.15 5.4a1.22 1.22 0 1 1 0-2.44 1.22 1.22 0 0 1 0 2.44ZM12.9 12.8h-2.1V9.55c0-.78-.01-1.78-1.08-1.78-1.09 0-1.25.85-1.25 1.72v3.31H6.37V6.3h2.01v.89h.03c.28-.53.97-1.09 1.99-1.09 2.13 0 2.5 1.4 2.5 3.22v3.48Z"/>
        </svg>
      </a>
      <div class="nav-mobile">
        <button
          type="button"
          class="nav-toggle"
          id="nav-toggle"
          aria-expanded="false"
          aria-controls="mobile-menu"
          aria-haspopup="true"
          aria-label="Open navigation menu"
        >
          <span class="icon-swap" aria-hidden="true">
            <svg class="icon-swap__svg" data-icon-state="a" viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <path d="M2.5 4.5h13M2.5 9h13M2.5 13.5h13"/>
            </svg>
            <svg class="icon-swap__svg" data-icon-state="b" viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <path d="M4 4l10 10M14 4L4 14"/>
            </svg>
          </span>
        </button>
        <nav class="mobile-menu" id="mobile-menu" aria-label="Mobile navigation" hidden>
          <a class="mobile-menu__link" href="/#projects">Projects</a>
          <a class="mobile-menu__link" href="/blog/">Write-ups</a>
          <a class="mobile-menu__link" href="/#experience">Skills</a>
          <a class="mobile-menu__link" href="/#about">About</a>
          <a class="mobile-menu__link" href="/#contact">Contact</a>
        </nav>
      </div>
      <button
        type="button"
        class="theme-toggle"
        id="theme-toggle"
        role="switch"
        aria-checked="false"
        aria-label="Light theme"
        title="Toggle dark/light theme"
      >
        <span class="theme-toggle__track-fill" aria-hidden="true"></span>
        <span class="theme-toggle__knob" aria-hidden="true">
          <svg class="theme-toggle__icon theme-toggle__icon--moon" data-icon-state="a" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M13.5 9.6A5.6 5.6 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1Z"/>
          </svg>
          <svg class="theme-toggle__icon theme-toggle__icon--sun" data-icon-state="b" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="8" cy="8" r="2.8"/>
            <path d="M8 1.75v1.5M8 12.75v1.5M1.75 8h1.5M12.75 8h1.5M3.58 3.58l1.06 1.06M11.36 11.36l1.06 1.06M12.42 3.58l-1.06 1.06M4.64 11.36l-1.06 1.06"/>
          </svg>
        </span>
      </button>
    </div>
  </div>
</header>
<div class="wrap">
  <main id="content">
"""

FOOT = """  </main>
</div>
<footer>
  <p>This site is self-hosted on my homelab server. <a href="/blog/zero-open-ports-website/">How I host it</a>.</p>
  <p style="margin-top:.45rem">Osvaldo Marino · Cybersecurity student · Atlanta, GA</p>
</footer>
<svg class="goo-fab-svg" aria-hidden="true" focusable="false">
  <defs>
    <filter id="fab-goo-filter" x="-35%" y="-560%" width="170%" height="700%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="7.5" result="blur"/>
      <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" result="goo"/>
      <feComposite in="SourceGraphic" in2="goo" operator="atop"/>
    </filter>
  </defs>
</svg>
<div class="goo-fab" id="goo-fab" data-open="false">
  <div class="goo-fab__goo" aria-hidden="true">
    <span class="goo-fab__blob goo-fab__blob--item"></span>
    <span class="goo-fab__blob goo-fab__blob--item"></span>
    <span class="goo-fab__blob goo-fab__blob--item"></span>
    <span class="goo-fab__blob goo-fab__blob--main"></span>
  </div>
  <div class="goo-fab__list" id="goo-fab-list" hidden>
    <a class="goo-fab__action" href="https://github.com/oemarino" target="_blank" rel="noopener noreferrer" aria-label="GitHub">
      <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8Z"/></svg>
      <span class="goo-fab__tip" aria-hidden="true">GitHub</span>
    </a>
    <a class="goo-fab__action" href="/blog/" aria-label="Blog">
      <svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2.5h10v11H3zM5.5 6h5M5.5 8.5h5M5.5 11h3"/></svg>
      <span class="goo-fab__tip" aria-hidden="true">Blog</span>
    </a>
    <a class="goo-fab__action" href="/#contact" aria-label="Contact">
      <svg viewBox="0 0 16 16" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3.5" width="12" height="9" rx="1.5"/><path d="m2.5 4.2 5.5 4.3 5.5-4.3"/></svg>
      <span class="goo-fab__tip" aria-hidden="true">Contact</span>
    </a>
  </div>
  <button type="button" class="goo-fab__toggle" id="goo-fab-toggle" aria-expanded="false" aria-controls="goo-fab-list" aria-label="Quick actions">
    <svg class="goo-fab__plus" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
      <path d="M10 4v12M4 10h12"/>
    </svg>
  </button>
</div>
<script src="/js/icon-swap.js" defer></script>
<script src="/js/toast.js" defer></script>
<script src="/js/theme-toggle.js" defer></script>
<script src="/js/sticky-header.js" defer></script>
<script src="/js/nav-dropdown.js" defer></script>
<script src="/js/mobile-nav.js" defer></script>
<script src="/js/mobile-fab.js" defer></script>
</body>
</html>
"""


def page(title: str, desc: str, canonical: str, body: str) -> str:
    return (
        HEAD.format(
            title=html.escape(title),
            desc=html.escape(desc),
            canonical=canonical,
            nav=NAV,
        )
        + body
        + FOOT
    )


def estimate_read_mins(slug: str) -> int:
    src = POST_DIR / f"{slug}.html"
    if not src.exists():
        return 3
    plain_words = len(re.findall(r"\b\w+\b", re.sub(r"<[^>]+>", " ", src.read_text())))
    return max(2, round(plain_words / 210))


def write_index() -> None:
    items = []
    json_items = []
    for p in POSTS:
        mins = estimate_read_mins(p["slug"])
        tag_chips = "".join(f'<span class="tag">{html.escape(t)}</span>' for t in p.get("tags", []))
        skel_chips = "".join('<span class="post__skel-chip"></span>' for _ in range(4))
        items.append(
            f'''      <article class="card blog-card post--handoff" data-handoff-card data-blog-cat="{p["category"]}">
        <div class="post__skeleton post__skeleton--card" aria-hidden="true">
          <div class="post__skel-head post__skel-head--card">
            <span class="post__skel-bar post__skel-bar--eyebrow"></span>
            <span class="post__skel-bar post__skel-bar--date"></span>
            <span class="post__skel-bar post__skel-bar--title"></span>
          </div>
          <div class="post__skel-lines">
            <span class="post__skel-bar post__skel-bar--line1"></span>
            <span class="post__skel-bar post__skel-bar--line2"></span>
            <span class="post__skel-bar post__skel-bar--result"></span>
            <div class="post__skel-chips">{skel_chips}</div>
          </div>
        </div>
        <span class="post__shimmer" aria-hidden="true"></span>
        <div class="blog-card__top">
          <span class="meta">{html.escape(p["tag"])}</span>
          <span class="blog-card__when">{p["date"][1]} · {mins} min read</span>
        </div>
        <h2 class="post__title"><a class="card-stretch-link" href="/blog/{p["slug"]}/">{html.escape(p["title"])}</a></h2>
        <p class="post__blurb blog-card__blurb">{html.escape(p["blurb"])}</p>
        <p class="blog-card__result">{html.escape(p["result"])}</p>
        <div class="tags">{tag_chips}</div>
        <p class="project__cta rm-cta blog-card__cta" data-read-more aria-hidden="true"><span class="rm-text">Read the write-up<span class="rm-text__line"></span></span><span class="rm-arrow"><svg viewBox="0 0 20 14" width="18" height="12" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><line class="rm-arrow__shaft" x1="1.5" y1="7" x2="11.5" y2="7"/><g class="rm-arrow__head"><path class="rm-arrow__top" d="M8.5 3.5 12.5 7"/><path class="rm-arrow__bot" d="M8.5 10.5 12.5 7"/></g></svg></span></p>
      </article>'''
        )
        json_items.append(
            {
                "slug": p["slug"],
                "title": p["title"],
                "category": p["category"],
                "tag": p["tag"],
                "tags": p.get("tags", []),
                "date": p["date"][1],
                "readMinutes": mins,
                "result": p["result"],
                "blurb": p["blurb"],
            }
        )

    body = f"""    <div class="blog-head">
      <div class="section-head">
        <h1 id="writeups-h" style="font-size:1.85rem;margin:0 0 .4rem">Write-ups</h1>
        <p class="note">Hands-on write-ups from my cybersecurity homelab. Sanitized configs are on <a href="https://github.com/oemarino/homelab" target="_blank" rel="noopener noreferrer">GitHub</a>.</p>
      </div>
      <div class="blog-search" id="blog-search" data-open="false" data-placeholder="hide">
        <div class="blog-search__shell" id="blog-search-shell">
          <button
            type="button"
            class="blog-search__trigger"
            id="blog-search-trigger"
            aria-expanded="false"
            aria-controls="blog-search-input"
            aria-label="Search posts"
          >
            <svg class="blog-search__icon" viewBox="0 0 18 18" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="8" cy="8" r="5.2"/>
              <path d="m12 12 3.6 3.6"/>
            </svg>
          </button>
          <input
            type="search"
            class="blog-search__input"
            id="blog-search-input"
            placeholder="Search posts…"
            aria-label="Search write-ups"
            autocomplete="off"
            tabindex="-1"
          >
          <button
            type="button"
            class="blog-search__clear"
            id="blog-search-clear"
            aria-label="Clear search"
            tabindex="-1"
          >
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
    <div class="work-tabs" role="tablist" aria-label="Filter write-ups" id="blog-tabs">
      <span class="work-tabs__pill" aria-hidden="true"></span>
      <button type="button" class="work-tabs__tab is-pill-under" role="tab" id="btab-all" aria-selected="true" aria-controls="blog-posts" tabindex="0" data-filter="all">All</button>
      <button type="button" class="work-tabs__tab" role="tab" id="btab-hardening" aria-selected="false" aria-controls="blog-posts" tabindex="-1" data-filter="hardening">Hardening</button>
      <button type="button" class="work-tabs__tab" role="tab" id="btab-detection" aria-selected="false" aria-controls="blog-posts" tabindex="-1" data-filter="detection">Detection</button>
      <button type="button" class="work-tabs__tab" role="tab" id="btab-hosting" aria-selected="false" aria-controls="blog-posts" tabindex="-1" data-filter="hosting">Hosting</button>
      <button type="button" class="work-tabs__tab" role="tab" id="btab-incidents" aria-selected="false" aria-controls="blog-posts" tabindex="-1" data-filter="incident-reports">Incident reports</button>
    </div>
    <section class="posts blog-grid" id="blog-posts" aria-labelledby="writeups-h">
{chr(10).join(items)}
    </section>
    <p class="card blog-search-empty" id="blog-search-empty" hidden>No write-ups match that filter.</p>
    <span class="sr-only" id="blog-live" aria-live="polite" aria-atomic="true"></span>
    <p class="site-note" style="margin-top:1.4rem;padding:0 .2rem">This site is self-hosted on my homelab server. <a href="/blog/zero-open-ports-website/">How I host it</a>.</p>
"""
    out = SITE / "blog" / "index.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    html_out = page(
        "Write-ups | Osvaldo Marino",
        "Hands-on cybersecurity write-ups by Osvaldo Marino: Greenbone hardening, a Wazuh home SOC, a simulated-attack incident report, and self-hosting with zero open ports.",
        "https://osvaldomarino.dev/blog/",
        body,
    ).replace(
        '<script src="/js/mobile-nav.js" defer></script>',
        '<script src="/js/mobile-nav.js" defer></script>\n<script src="/js/blog-handoff.js" defer></script>\n<script src="/js/blog-filter.js" defer></script>\n<script src="/js/blog-search.js" defer></script>\n<script src="/js/card-tilt.js" defer></script>\n<script src="/js/text-reveal.js" defer></script>\n<script src="/js/edge-glow.js" defer></script>\n<script src="/js/read-more-arrow.js" defer></script>',
    )
    out.write_text(html_out)

    json_out = SITE / "blog" / "posts.json"
    json_out.write_text(json.dumps(json_items, indent=2) + "\n")


def slugify(text: str) -> str:
    clean = re.sub(r"<[^>]+>", "", text)
    clean = html.unescape(clean).lower()
    clean = re.sub(r"[^a-z0-9]+", "-", clean).strip("-")
    return clean or "section"


def enhance_post_html(article: str, tags: list[str]) -> tuple[str, list[tuple[str, str]]]:
    # 1. Estimate reading time (~210 wpm)
    plain_words = len(re.findall(r"\b\w+\b", re.sub(r"<[^>]+>", " ", article)))
    read_mins = max(2, round(plain_words / 210))

    # Inject reading time into .meta and tag chips before </header>
    article = article.replace(
        "<span>· Osvaldo Marino</span>",
        f'<span>· {read_mins} min read</span><span>· Osvaldo Marino</span>',
        1,
    )
    tag_chips = "".join(f'<span class="tag">{html.escape(t)}</span>' for t in tags)
    article = article.replace(
        "</header>",
        f'      <div class="post-tags">{tag_chips}</div>\n     </header>',
        1,
    )

    # 2. Add stable IDs to <h2> elements & collect TOC entries
    toc_entries: list[tuple[str, str]] = []
    used_ids: set[str] = set()

    def repl_h2(match: re.Match[str]) -> str:
        inner = match.group(1)
        base = slugify(inner)
        hid = base
        n = 2
        while hid in used_ids:
            hid = f"{base}-{n}"
            n += 1
        used_ids.add(hid)
        toc_entries.append((hid, html.unescape(re.sub(r"<[^>]+>", "", inner)).strip()))
        return f'<h2 id="{hid}">{inner}</h2>'

    article = re.sub(r"<h2>(.*?)</h2>", repl_h2, article, flags=re.S)

    # 3. Wrap <pre><code> blocks with language header + morphing Copy button
    def repl_pre(match: re.Match[str]) -> str:
        lang = match.group(1) or "Code"
        code_inner = match.group(2)
        return (
            '<div class="code-block">'
            '<div class="code-block__head">'
            f'<span class="code-block__lang">{html.escape(lang)}</span>'
            '<button type="button" class="code-copy" data-state="idle" aria-pressed="false" aria-label="Copy code">'
            '<span class="code-copy__bar" aria-hidden="true"></span>'
            '<span class="icon-swap code-copy__icon" aria-hidden="true">'
            '<svg class="icon-swap__svg" data-icon-state="a" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="5" width="8.5" height="8.5" rx="1.5"/><path d="M3.5 11H3a1.5 1.5 0 0 1-1.5-1.5V3A1.5 1.5 0 0 1 3 1.5h6.5A1.5 1.5 0 0 1 11 3v.5"/></svg>'
            '<svg class="icon-swap__svg" data-icon-state="b" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5 6.3 11.8 13 4.8"/></svg>'
            '</span>'
            '<span class="code-copy__text">'
            '<span class="code-copy__label code-copy__label--idle">Copy</span>'
            '<span class="code-copy__label code-copy__label--done">Copied</span>'
            '</span>'
            "</button>"
            "</div>"
            f"<pre><code>{code_inner}</code></pre>"
            "</div>"
        )

    article = re.sub(
        r'<pre(?:\s+data-lang="([^"]*)")?><code>(.*?)</code></pre>',
        repl_pre,
        article,
        flags=re.S,
    )

    return article, toc_entries


def write_posts() -> None:
    for i, p in enumerate(POSTS):
        src = POST_DIR / f"{p['slug']}.html"
        if not src.exists():
            raise SystemExit(f"Missing post body: {src}")
        raw_article = src.read_text()
        article, toc_entries = enhance_post_html(raw_article, p.get("tags", []))

        toc_links = "\n".join(
            f'          <li><a href="#{hid}">{html.escape(label)}</a></li>'
            for hid, label in toc_entries
        )
        mobile_toc = (
            f"""      <details class="post-toc-mobile">
        <summary>On this page</summary>
        <ol>
{toc_links}
        </ol>
      </details>"""
            if toc_entries
            else ""
        )
        desktop_toc = (
            f"""    <aside class="post-toc-rail" aria-label="Table of contents">
      <nav class="post-toc" id="post-toc-nav">
        <p class="post-toc__title">On this page</p>
        <ol>
{toc_links}
        </ol>
      </nav>
    </aside>"""
            if toc_entries
            else ""
        )

        # Insert mobile collapsible TOC right after </header>
        if mobile_toc:
            article = article.replace("</header>", "</header>\n" + mobile_toc, 1)

        prev = POSTS[i - 1] if i else None
        nxt = POSTS[i + 1] if i + 1 < len(POSTS) else None

        pager_cards = []
        if prev:
            pager_cards.append(
                f'''        <a class="post-pager__card" href="/blog/{prev["slug"]}/">
          <span class="post-pager__dir">← Previous</span>
          <span class="post-pager__title">{html.escape(prev["title"])}</span>
        </a>'''
            )
        else:
            pager_cards.append('        <div class="post-pager__spacer" aria-hidden="true"></div>')

        if nxt:
            pager_cards.append(
                f'''        <a class="post-pager__card post-pager__card--next" href="/blog/{nxt["slug"]}/">
          <span class="post-pager__dir">Next →</span>
          <span class="post-pager__title">{html.escape(nxt["title"])}</span>
        </a>'''
            )

        body = f"""    <div class="post-layout">
      <article class="card article-card" id="post-article">
{article}
        <div class="useful-bar">
          <button
            type="button"
            class="useful-heart"
            id="useful-heart"
            aria-pressed="false"
            data-slug="{p["slug"]}"
          >
            <span class="useful-heart__icon" aria-hidden="true">
              <svg class="useful-heart__svg" viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
                <defs>
                  <clipPath id="heart-liquid-clip">
                    <path d="M16 27.6C16 27.6 4.4 20.1 4.4 11.4c0-3.7 2.9-6.6 6.5-6.6 2.1 0 4 1 5.1 2.7 1.1-1.7 3-2.7 5.1-2.7 3.6 0 6.5 2.9 6.5 6.6 0 8.7-11.6 16.2-11.6 16.2Z"/>
                  </clipPath>
                </defs>
                <g clip-path="url(#heart-liquid-clip)">
                  <path class="useful-heart__liquid-back" d="M-4 30 L36 30 L36 34 L-4 34 Z"/>
                  <path class="useful-heart__liquid" d="M-4 30 L36 30 L36 34 L-4 34 Z"/>
                </g>
                <path class="useful-heart__outline" d="M16 27.6C16 27.6 4.4 20.1 4.4 11.4c0-3.7 2.9-6.6 6.5-6.6 2.1 0 4 1 5.1 2.7 1.1-1.7 3-2.7 5.1-2.7 3.6 0 6.5 2.9 6.5 6.6 0 8.7-11.6 16.2-11.6 16.2Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>
              </svg>
            </span>
            <span class="useful-heart__label">Found this useful</span>
          </button>
          <span class="useful-bar__note" id="useful-note">Saved locally in this browser</span>
        </div>
        <nav class="post-pager" aria-label="Adjacent write-ups">
{chr(10).join(pager_cards)}
        </nav>
        <p class="post-back"><a href="/blog/">← Back to all write-ups</a></p>
      </article>
{desktop_toc}
    </div>
"""
        outdir = SITE / "blog" / p["slug"]
        outdir.mkdir(parents=True, exist_ok=True)
        post_html = page(
            f'{p["title"]} | Osvaldo Marino',
            p["desc"],
            f'https://osvaldomarino.dev/blog/{p["slug"]}/',
            body,
        ).replace(
            '<script src="/js/mobile-nav.js" defer></script>',
            '<script src="/js/mobile-nav.js" defer></script>\n<script src="/js/liquid-heart.js" defer></script>\n<script src="/js/blog-post.js" defer></script>\n<script src="/js/card-tilt.js" defer></script>\n<script src="/js/edge-glow.js" defer></script>',
        )
        (outdir / "index.html").write_text(post_html)


def main() -> None:
    write_index()
    write_posts()
    print(f"Wrote {len(POSTS)} posts and site/blog/index.html")


if __name__ == "__main__":
    main()
