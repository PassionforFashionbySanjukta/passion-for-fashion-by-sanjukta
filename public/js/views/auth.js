/**
 * Authentication Modal: Email/Password, Phone OTP (provider-notice),
 * Google & Apple Sign-In (provider-notice), Password Recovery,
 * Registration with NO body measurements required + guardian consent safeguard.
 */
import { api, setToken } from '../api.js';
import { esc, openModal, toast } from '../ui.js';

export function openAuthModal(initialMode = 'login', state, onSuccess) {
  const countries = state.bootstrap?.countries || [];
  let mode = initialMode;

  const render = () => {
    const html = `
      <div class="row" style="margin-bottom:16px;">
        <button class="chip ${mode === 'login' ? 'active' : ''}" id="auth-tab-login">Sign In</button>
        <button class="chip ${mode === 'register' ? 'active' : ''}" id="auth-tab-register">Create Account</button>
        <button class="chip ${mode === 'otp' ? 'active' : ''}" id="auth-tab-otp">Phone OTP</button>
      </div>

      ${mode === 'login' ? `
        <form id="auth-login-form" class="stack">
          <div class="field"><label>Email or Phone Number</label><input class="input" name="email" required placeholder="you@example.com or 10-digit phone" /></div>
          <div class="field"><label>Password</label><input class="input" name="password" type="password" required placeholder="••••••••" /></div>
          <button class="btn btn-primary btn-block" type="submit">Sign In</button>
          <div class="between small">
            <a href="#" id="auth-forgot" class="muted">Forgot password?</a>
            <a href="#" id="auth-switch-reg" class="muted">New here? Create an account</a>
          </div>
        </form>
      ` : ''}

      ${mode === 'register' ? `
        <form id="auth-reg-form" class="stack">
          <div class="notice notice-privacy xs">No body measurements are required at registration. Your wardrobe remains strictly private by default.</div>
          <div class="grid grid-2">
            <div class="field"><label>Full Name *</label><input class="input" name="name" required placeholder="Your name" /></div>
            <div class="field"><label>Country *</label>
              <select class="input" name="country_code">
                ${countries.map((c) => `<option value="${esc(c.code)}" ${c.code === state.country ? 'selected' : ''}>${esc(c.name)} (${esc(c.default_currency)})</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Email *</label><input class="input" name="email" type="email" required placeholder="you@example.com" /></div>
            <div class="field"><label>Phone Number</label><input class="input" name="phone" placeholder="+91 / +44 ..." /></div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Preferred Language</label>
              <select class="input" name="preferred_language"><option value="en">English</option><option value="hi">हिन्दी (Hindi)</option></select>
            </div>
            <div class="field"><label>Password (min 6 chars) *</label><input class="input" name="password" type="password" required minlength="6" /></div>
          </div>
          <div class="grid grid-2">
            <div class="field"><label>Date of Birth (optional, age safeguard)</label><input class="input" name="date_of_birth" type="date" id="reg-dob" /></div>
            <div class="field"><label>Referral Code (optional)</label><input class="input" name="referral_code" placeholder="e.g. SANJUKTA-STUDIO" /></div>
          </div>
          <div id="guardian-box" style="display:none;" class="notice notice-warn stack">
            <strong class="xs">Guardian Safeguard (under 18)</strong>
            <label class="row xs"><input type="checkbox" name="guardian_consent" /> I confirm a parent/guardian consents to my use of PassionforFashionbySanjukta.</label>
            <input class="input" name="guardian_contact" placeholder="Parent/guardian email or phone" />
          </div>
          <div class="field"><label>General Lifestyle & Preferences (optional)</label><textarea class="input" name="lifestyle_notes" placeholder="e.g. Student, hybrid office, love comfort-first natural fabrics..." style="min-height:60px;"></textarea></div>
          <button class="btn btn-primary btn-block" type="submit">Create My Private Account</button>
        </form>
      ` : ''}

      ${mode === 'otp' ? `
        <div class="stack">
          <div class="notice small">Phone OTP verification connects to <strong>Twilio Verify / Firebase Auth</strong>. Configure credentials in <code>backend/config.example.env</code> to enable live SMS delivery.</div>
          <div class="field"><label>Mobile Number</label><input class="input" id="otp-phone" placeholder="+91 98XXX XXXXX" /></div>
          <button class="btn btn-primary" id="otp-send-btn">Request OTP Code</button>
        </div>
      ` : ''}

      <div class="divider"></div>
      <div class="grid grid-2">
        <button class="btn" id="oauth-google">Continue with Google</button>
        <button class="btn" id="oauth-apple">Continue with Apple</button>
      </div>
    `;

    openModal(mode === 'register' ? 'Create Your Account' : mode === 'otp' ? 'Phone OTP Sign-In' : 'Welcome Back', html, {
      onMount: (close, body) => {
        body.querySelector('#auth-tab-login').onclick = () => { mode = 'login'; render(); };
        body.querySelector('#auth-tab-register').onclick = () => { mode = 'register'; render(); };
        body.querySelector('#auth-tab-otp').onclick = () => { mode = 'otp'; render(); };

        body.querySelector('#auth-switch-reg')?.addEventListener('click', (e) => { e.preventDefault(); mode = 'register'; render(); });

        body.querySelector('#auth-login-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const res = await api('/api/auth/login', { method: 'POST', body: Object.fromEntries(fd.entries()) });
            setToken(res.token);
            toast(`Signed in as ${res.user.name}`, 'success');
            close();
            onSuccess(res);
          } catch (err) { toast(err.message, 'error'); }
        });

        const dob = body.querySelector('#reg-dob');
        dob?.addEventListener('change', () => {
          const box = body.querySelector('#guardian-box');
          if (!dob.value) { box.style.display = 'none'; return; }
          const age = (Date.now() - new Date(dob.value).getTime()) / (365.25 * 86400000);
          box.style.display = age < 18 ? 'flex' : 'none';
        });

        body.querySelector('#auth-reg-form')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          const payload = Object.fromEntries(fd.entries());
          payload.guardian_consent = fd.get('guardian_consent') === 'on';
          if (payload.date_of_birth) {
            const age = (Date.now() - new Date(payload.date_of_birth).getTime()) / (365.25 * 86400000);
            if (age < 18 && !payload.guardian_consent) return toast('Guardian consent is required for customers under 18.', 'error');
          }
          try {
            const res = await api('/api/auth/register', { method: 'POST', body: payload });
            setToken(res.token);
            toast('Account created! Welcome to PassionforFashionbySanjukta.', 'success');
            close();
            onSuccess(res);
          } catch (err) { toast(err.message, 'error'); }
        });

        const providerNotice = async (provider) => {
          try {
            await api('/api/auth/provider-notice', { method: 'POST', body: { provider } });
          } catch (err) {
            toast(err.message, 'info');
          }
        };
        body.querySelector('#oauth-google').onclick = () => providerNotice('google');
        body.querySelector('#oauth-apple').onclick = () => providerNotice('apple');
        body.querySelector('#auth-forgot')?.addEventListener('click', (e) => { e.preventDefault(); providerNotice('reset'); });
        body.querySelector('#otp-send-btn')?.addEventListener('click', () => providerNotice('otp'));
      }
    });
  };
  render();
}
