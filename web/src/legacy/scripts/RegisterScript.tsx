// @ts-nocheck
"use client";
// The original page script from the old template, unchanged.
// It runs once after the page is shown, like the <script> at the end of the old page.
/* eslint-disable */
import { useEffect } from "react";

let started = false;

export function RegisterScript() {
  useEffect(() => {
    if (started) return;
    started = true;
    (function(){
      // ---- show/hide password ----
      document.querySelectorAll('.toggle-pw').forEach(function(btn){
        btn.addEventListener('click', function(){
          var input = document.getElementById(btn.dataset.target);
          var showing = input.type === 'text';
          input.type = showing ? 'password' : 'text';
          btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
          btn.querySelector('.eye').style.opacity = showing ? '1' : '.55';
        });
      });

      // ---- country select: keep the floating label "up" once a choice is made ----
      var countryField = document.getElementById('countryField');
      var countrySelect = document.getElementById('country');
      countrySelect.addEventListener('change', function(){
        countryField.classList.toggle('select-field', true);
      });

      // ---- password strength + requirements ----
      var pw = document.getElementById('password');
      var bars = document.querySelectorAll('.strength-bars i');
      var strengthText = document.getElementById('strengthText');
      var reqItems = {
        len: function(v){ return v.length >= 8; },
        upper: function(v){ return /[A-Z]/.test(v); },
        num: function(v){ return /[0-9]/.test(v); },
        special: function(v){ return /[^A-Za-z0-9]/.test(v); }
      };
      var colors = ['#EF4444', '#F59E0B', '#3B82F6', '#22C55E'];
      var labels = ['Weak', 'Fair', 'Good', 'Strong'];

      function evalPassword(){
        var v = pw.value;
        var score = 0;
        Object.keys(reqItems).forEach(function(key){
          var met = reqItems[key](v);
          var li = document.querySelector('.requirements li[data-req="' + key + '"]');
          li.classList.toggle('met', met);
          if (met) score++;
        });
        bars.forEach(function(bar, i){
          bar.style.background = (v.length && i < score) ? colors[Math.max(score - 1, 0)] : 'rgba(15,23,42,.09)';
        });
        strengthText.textContent = v.length ? labels[Math.max(score - 1, 0)] : '—';
        checkMatch();
      }
      pw.addEventListener('input', evalPassword);

      // ---- confirm password live match ----
      var confirm = document.getElementById('confirm_password');
      var matchMsg = document.getElementById('matchMsg');
      function checkMatch(){
        if (!confirm.value){ matchMsg.textContent = ''; matchMsg.className = 'match-msg'; return; }
        var ok = confirm.value === pw.value;
        matchMsg.className = 'match-msg ' + (ok ? 'ok' : 'bad');
        matchMsg.innerHTML = ok
          ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M20 6 9 17l-5-5"/></svg> Passwords match'
          : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg> Passwords do not match';
      }
      confirm.addEventListener('input', checkMatch);

      // ---- submit: ripple + loading state (form still submits normally) ----
      var submitBtn = document.getElementById('submitBtn');
      submitBtn.addEventListener('click', function(e){
        var rect = submitBtn.getBoundingClientRect();
        var ripple = document.createElement('span');
        ripple.className = 'ripple';
        var size = Math.max(rect.width, rect.height);
        ripple.style.width = ripple.style.height = size + 'px';
        ripple.style.left = (e.clientX - rect.left - size / 2) + 'px';
        ripple.style.top = (e.clientY - rect.top - size / 2) + 'px';
        submitBtn.appendChild(ripple);
        setTimeout(function(){ ripple.remove(); }, 650);
      });

      document.getElementById('regForm').addEventListener('submit', function(){
        submitBtn.classList.add('loading');
      });

      // ---- role (learner / teacher / parent): must pick one before submitting ----
      var roleGroup = document.getElementById('roleGroup');
      roleGroup.querySelectorAll('input[name="role"]').forEach(function(r){
        r.addEventListener('change', function(){ roleGroup.classList.remove('error'); });
      });

      document.getElementById('regForm').addEventListener('submit', function(e){
        if (!document.querySelector('input[name="role"]:checked')){
          e.preventDefault();
          submitBtn.classList.remove('loading');   // undo the spinner added by the handler above
          roleGroup.classList.add('error');
          roleGroup.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    })();
  }, []);
  return null;
}
