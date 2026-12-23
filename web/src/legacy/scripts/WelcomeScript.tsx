// @ts-nocheck
"use client";
// The original page script from the old template, unchanged (only the two Jinja values now come in as props).
// It runs once after the page is shown, like the <script> at the end of the old page.
/* eslint-disable */
import { useEffect } from "react";

let started = false;

export function WelcomeScript({ careers, coursesReady }: { careers: any[]; coursesReady: boolean }) {
  useEffect(() => {
    if (started) return;
    started = true;
    (function () {
      'use strict';
      const CAREERS = careers;
      const COURSES_READY = coursesReady;
      const $ = id => document.getElementById(id);
      const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      let step = 1, grade = '', career = null;   // career: null = not chosen, '' = not sure

      // careers grouped by field
      const groups = {};
      CAREERS.forEach(c => { (groups[c.area_label] = groups[c.area_label] || []).push(c); });
      $('wlCareers').innerHTML = Object.keys(groups).map(g => '<div class="wl-group">' + esc(g) + '</div><div class="wl-cgrid">' +
        groups[g].map(c => '<button type="button" class="wl-opt wl-career" data-career="' + esc(c.key) + '" aria-pressed="false" style="--cc:' + esc(c.color) + '">' +
          '<span class="ic"><i class="fas ' + esc(c.icon) + '" aria-hidden="true"></i></span>' + esc(c.name) + '</button>').join('') + '</div>').join('');

      function show(n) {
        step = n;
        [1, 2, 3].forEach(i => { $('step' + i).hidden = i !== n; });
        document.querySelectorAll('.wl-steps i').forEach((el, i) => el.classList.toggle('on', i < n));
        $('wlErr').textContent = '';
        if (n === 3) {
          $('wlSkip').hidden = true;
          $('wlActs').innerHTML = (COURSES_READY ? '<a class="wl-btn o" href="/courses"><i class="fas fa-book-open"></i> Start my first course</a>' : '') +
            '<a class="wl-btn p" href="/dashboard">Go to my dashboard <i class="fas fa-arrow-right"></i></a>';
        } else {
          $('wlNext').disabled = n === 1 ? !grade : career === null;
        }
        const h = $('step' + n).querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
      }

      async function save(data) {
        const r = await fetch('/api/profile/details', { method: 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
        let d = null; try { d = await r.json(); } catch (e) {}
        if (!r.ok || !d || d.success === false) {
          const errs = d && d.errors ? Object.values(d.errors).join(' ') : '';
          throw new Error(errs || (d && d.message) || 'Could not save. Please try again.');
        }
      }

      document.addEventListener('click', async e => {
        const g = e.target.closest('[data-grade]');
        if (g) {
          grade = g.dataset.grade;
          document.querySelectorAll('[data-grade]').forEach(b => b.setAttribute('aria-pressed', String(b === g)));
          $('wlNext').disabled = false; return;
        }
        const c = e.target.closest('[data-career]');
        if (c) {
          career = c.dataset.career;
          document.querySelectorAll('[data-career]').forEach(b => b.setAttribute('aria-pressed', String(b === c)));
          $('wlNext').disabled = false; return;
        }
      });

      $('wlNext').addEventListener('click', async () => {
        const btn = $('wlNext'); btn.disabled = true;
        try {
          if (step === 1) { await save({ grade_level: grade }); show(2); }
          else if (step === 2) {
            const c = CAREERS.find(x => x.key === career);
            await save(c ? { dream_career: c.name, career_area: c.area } : { career_area: 'not_sure' });
            show(3);
          }
        } catch (err) { $('wlErr').textContent = err.message; btn.disabled = false; }
      });
      $('wlSkip').addEventListener('click', () => { if (step < 3) show(step + 1); });
    })();
  }, []);
  return null;
}
