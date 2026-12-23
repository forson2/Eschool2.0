// @ts-nocheck
"use client";
// The original page script from the old template, unchanged.
// It runs once after the page is shown, like the <script> at the end of the old page.
/* eslint-disable */
import { useEffect } from "react";

let started = false;

export function LearnScript() {
  useEffect(() => {
    if (started) return;
    started = true;
    (function () {
        // Reveal-on-scroll
        const revealEls = document.querySelectorAll('.eschool-page .reveal');
        const revealObserver = new IntersectionObserver((entries) => {
            entries.forEach(entry => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                    revealObserver.unobserve(entry.target);
                }
            });
        }, { threshold: 0.15 });
        revealEls.forEach(el => revealObserver.observe(el));

        const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

        // ---------- Live numbers ----------
        function compact(n) {
            if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'M';
            if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + 'K';
            return String(n);
        }
        function formatStat(el, n) {
            const suffix = el.dataset.suffix || '';
            return (el.dataset.compact ? compact(n) : n.toLocaleString()) + suffix;
        }

        // Count up the stats band from 0 to the real number when it scrolls into view
        function animateCount(el, end, duration) {
            if (prefersReducedMotion || end === 0) { el.textContent = formatStat(el, end); return; }
            let start = null;
            function step(ts) {
                if (!start) start = ts;
                const progress = Math.min((ts - start) / duration, 1);
                el.textContent = formatStat(el, Math.floor(progress * end));
                if (progress < 1) requestAnimationFrame(step);
            }
            requestAnimationFrame(step);
        }

        const statsSection = document.querySelector('.stats-section');
        if (statsSection) {
            const statsObserver = new IntersectionObserver((entries) => {
                entries.forEach(entry => {
                    if (entry.isIntersecting) {
                        statsSection.querySelectorAll('[data-count]').forEach(el => {
                            animateCount(el, parseInt(el.dataset.count, 10) || 0, 1600);
                        });
                        statsObserver.unobserve(entry.target);
                    }
                });
            }, { threshold: 0.4 });
            statsObserver.observe(statsSection);
        }

        // Refresh every 60 seconds while the tab is open; stops quietly if the endpoint is missing
        let liveTimer = null;
        function refreshStats() {
            if (document.hidden) return;
            fetch('/api/home-stats', { headers: { 'Accept': 'application/json' }, credentials: 'same-origin' })
                .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
                .then(data => {
                    document.querySelectorAll('.eschool-page [data-stat]').forEach(el => {
                        // keys like "subjects.Mathematics.courses" read nested values
                        const raw = el.dataset.stat.split('.').reduce((o, k) => (o == null ? undefined : o[k]), data);
                        const v = parseInt(raw, 10);
                        if (isNaN(v)) return;
                        el.dataset.count = v;
                        el.textContent = formatStat(el, v);
                    });
                })
                .catch(() => { clearInterval(liveTimer); });
        }
        liveTimer = setInterval(refreshStats, 60000);

        // ---------- How it works: role tabs ----------
        const tabs = Array.from(document.querySelectorAll('.eschool-page .role-tab'));
        function selectTab(tab, focus) {
            tabs.forEach(t => {
                const on = t === tab;
                t.setAttribute('aria-selected', String(on));
                t.tabIndex = on ? 0 : -1;
                document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
            });
            if (focus) tab.focus();
        }
        tabs.forEach((tab, i) => {
            tab.addEventListener('click', () => selectTab(tab));
            tab.addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
                e.preventDefault();
                const next = (i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length;
                selectTab(tabs[next], true);
            });
        });

        // Subtle mouse parallax on the hero illustration
        const heroArt = document.querySelector('.hero-art');
        if (heroArt && !prefersReducedMotion && window.matchMedia('(pointer:fine)').matches) {
            heroArt.addEventListener('mousemove', (e) => {
                const rect = heroArt.getBoundingClientRect();
                const x = (e.clientX - rect.left - rect.width / 2) / rect.width;
                const y = (e.clientY - rect.top - rect.height / 2) / rect.height;
                heroArt.querySelectorAll('.glass-card').forEach((card, i) => {
                    const depth = (i + 1) * 6;
                    card.style.transform = `translate(${x * depth}px, ${y * depth}px)`;
                });
            });
            heroArt.addEventListener('mouseleave', () => {
                heroArt.querySelectorAll('.glass-card').forEach(card => { card.style.transform = ''; });
            });
        }
    })();

    // Footer: keep the copyright year current
    document.querySelectorAll('.eschool-page [data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
  }, []);
  return null;
}
