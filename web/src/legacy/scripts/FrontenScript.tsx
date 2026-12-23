// @ts-nocheck
"use client";
// The original page script from the old template, unchanged.
// It runs once after the page is shown, like the <script> at the end of the old page.
/* eslint-disable */
import { useEffect } from "react";

let started = false;

export function FrontenScript() {
  useEffect(() => {
    if (started) return;
    started = true;
        (function () {
            var btn = document.getElementById('menuBtn'), panel = document.getElementById('menuPanel'),
                backdrop = document.getElementById('menuBackdrop'), body = document.body, closeTimer = null;
            function isOpen() { return body.classList.contains('menu-open'); }
            function openMenu() {
                clearTimeout(closeTimer);
                panel.hidden = false;
                requestAnimationFrame(function () { body.classList.add('menu-open'); });
                btn.setAttribute('aria-expanded', 'true'); btn.setAttribute('aria-label', 'Close menu');
                var first = panel.querySelector('a'); if (first) setTimeout(function () { first.focus(); }, 60);
            }
            function closeMenu(focusBtn) {
                if (!isOpen()) return;
                body.classList.remove('menu-open');
                btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-label', 'Open menu');
                closeTimer = setTimeout(function () { panel.hidden = true; }, 220);
                if (focusBtn) btn.focus();
            }
            btn.addEventListener('click', function () { isOpen() ? closeMenu(false) : openMenu(); });
            backdrop.addEventListener('click', function () { closeMenu(false); });
            panel.addEventListener('click', function (e) { if (e.target.closest('a')) closeMenu(false); });
            document.addEventListener('keydown', function (e) {
                if (!isOpen()) return;
                if (e.key === 'Escape') { closeMenu(true); return; }
                if (e.key === 'Tab') {   // keep the keyboard inside the open menu
                    var f = panel.querySelectorAll('a'); if (!f.length) return;
                    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); btn.focus(); }
                    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); btn.focus(); }
                    else if (document.activeElement === btn && !e.shiftKey) { e.preventDefault(); f[0].focus(); }
                }
            });
            window.addEventListener('resize', function () { if (window.innerWidth > 1000) closeMenu(false); });
            window.addEventListener('pageshow', function () { body.classList.remove('menu-open'); panel.hidden = true; btn.setAttribute('aria-expanded', 'false'); });
            try { localStorage.removeItem('activeNavLink'); } catch (e) { /* old highlight memory, no longer used */ }
        })();

  }, []);
  return null;
}
