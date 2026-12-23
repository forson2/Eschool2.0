// @ts-nocheck
"use client";
// The original page script from the old template, unchanged.
// It runs once after the page is shown, like the <script> at the end of the old page.
/* eslint-disable */
import { useEffect } from "react";

let started = false;

export function LoginScript() {
  useEffect(() => {
    if (started) return;
    started = true;
    (function () {
        // Show / hide password
        var pwInput = document.getElementById('password');
        var toggle = document.getElementById('togglePw');
        toggle.addEventListener('click', function () {
            var showing = pwInput.type === 'text';
            pwInput.type = showing ? 'password' : 'text';
            toggle.classList.toggle('is-visible', !showing);
            toggle.setAttribute('aria-pressed', String(!showing));
            toggle.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
        });

        // Button ripple effect
        var submitBtn = document.getElementById('submitBtn');
        submitBtn.addEventListener('click', function (e) {
            var rect = submitBtn.getBoundingClientRect();
            var ripple = document.createElement('span');
            var size = Math.max(rect.width, rect.height);
            ripple.className = 'ripple';
            ripple.style.width = ripple.style.height = size + 'px';
            ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
            ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
            submitBtn.appendChild(ripple);
            setTimeout(function () { ripple.remove(); }, 650);
        });
        // Loading state on submit (real form submit still proceeds/navigates)
        var form = document.getElementById('loginForm');
        form.addEventListener('submit', function () {
            if (!form.checkValidity()) return;
            submitBtn.classList.add('is-loading');
            submitBtn.disabled = true;
            submitBtn.querySelector('.label-text').textContent = 'Signing in…';
        });

        // "Remember me" also applies when signing in with Google
        var remember = document.getElementById('remember');
        var googleBtn = document.getElementById('googleBtn');
        if (remember && googleBtn) {
            var base = googleBtn.getAttribute('href').split('?')[0];
            var syncGoogle = function () { googleBtn.setAttribute('href', base + (remember.checked ? '?remember=1' : '')); };
            remember.addEventListener('change', syncGoogle);
            syncGoogle();
        }

        // Footer year
        document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });
    })();
  }, []);
  return null;
}
