/**
 * Public Editorial Website — All 12 required sections before registration.
 * Dynamically powered by CMS, live services, telecom-style recharge plans,
 * independent country-specific pricing, sample lookbooks & moderated reviews.
 */
import { t, formatMoney, priceFor } from '../i18n.js';
import { esc, openModal } from '../ui.js';

export function renderPublicSite(state, handlers) {
  const { bootstrap, lang, country, user } = state;
  const cms = bootstrap?.cms || {};
  const services = bootstrap?.services || [];
  const plans = (bootstrap?.plans || []).filter((p) => !p.is_addon_pack);
  const packs = (bootstrap?.plans || []).filter((p) => p.is_addon_pack);
  const samples = bootstrap?.sample_lookbooks || [];
  const reviews = bootstrap?.published_reviews || [];
  const countries = bootstrap?.countries || [];
  const currencies = bootstrap?.currencies || [];
  const faqs = cms.faqs || [];

  const cmsText = (key, fallback = '') => (cms[key] && (cms[key][lang] || cms[key].en)) || fallback;

  return `
  <header class="site-header">
    <nav class="site-nav">
      <div class="brand" data-nav="home">
        <span class="brand-name">${esc(t('brand', lang))}</span>
        <span class="brand-tag">${esc(t('tagline', lang))}</span>
      </div>
      <div class="nav-links">
        <a href="#about">${esc(t('nav_about', lang))}</a>
        <a href="#how">${esc(t('nav_how', lang))}</a>
        <a href="#services">${esc(t('nav_services', lang))}</a>
        <a href="#plans">${esc(t('nav_plans', lang))}</a>
        <a href="#examples">${esc(t('nav_looks', lang))}</a>
        <a href="#faqs">${esc(t('nav_faqs', lang))}</a>
        <a href="#contact">${esc(t('nav_contact', lang))}</a>
      </div>
      <div class="nav-actions">
        <select id="pub-country" class="input" style="width:auto;padding:5px 8px;font-size:12px;" aria-label="Country">
          ${countries.map((c) => `<option value="${esc(c.code)}" ${c.code === country ? 'selected' : ''}>${esc(c.code)} · ${esc(c.default_currency)}</option>`).join('')}
        </select>
        <button class="btn btn-ghost btn-sm" id="pub-lang-toggle">${lang === 'en' ? 'हिन्दी' : 'EN'}</button>
        ${user
          ? `<button class="btn btn-primary btn-sm" data-action="enter-app">${esc(user.role === 'founder' ? t('founder_studio', lang) : t('dashboard', lang))}</button>`
          : `<button class="btn btn-ghost btn-sm" data-action="open-login">${esc(t('sign_in', lang))}</button>
             <button class="btn btn-primary btn-sm" data-action="open-register">${esc(t('create_account', lang))}</button>`
        }
      </div>
    </nav>
  </header>

  <main>
    <!-- HERO -->
    <section class="hero" id="home">
      <div>
        <span class="eyebrow">${esc(cmsText('hero_eyebrow', 'Human-Led Personal Styling Studio'))}</span>
        <h1>${esc(cmsText('hero_title', t('tagline', lang)))}</h1>
        <p class="lead">${esc(cmsText('hero_subtitle'))}</p>
        <div class="row">
          <button class="btn btn-primary btn-lg" data-action="open-register">${esc(t('cta_discover', lang))}</button>
          <a href="#services" class="btn btn-lg">${esc(t('cta_explore', lang))}</a>
        </div>
        <div class="trust-strip">
          <div><strong>Human-Led Always</strong>Zero AI outfit generation</div>
          <div><strong>Private by Default</strong>Protected digital wardrobes</div>
          <div><strong>International Studio</strong>Independent local pricing</div>
          <div><strong>No Body Measurements</strong>Required at registration</div>
        </div>
      </div>
      <div class="hero-media">
        <img src="/assets/founder-portrait.jpg?v=sanjukta" fetchpriority="high" decoding="async" style="object-position:center 22%;" alt="Sanjukta Paul, Founder of PassionforFashionbySanjukta" />
        <div class="hero-caption">
          <span><strong>Atelier Curated</strong> · By Sanjukta Paul</span>
          <span class="badge badge-gold">Est. Worldwide</span>
        </div>
      </div>
    </section>

    <!-- ABOUT -->
    <section class="pub-section alt" id="about">
      <div class="container about-split">
        <div class="portrait-frame">
          <img src="/assets/look-festive-saree.jpg" loading="lazy" decoding="async" alt="Sanjukta Paul, Founder & Principal Personal Stylist" />
        </div>
        <div class="stack">
          <span class="eyebrow">About the Studio</span>
          <h2 style="font-size:clamp(32px,3.6vw,46px);">${esc(cmsText('about_title'))}</h2>
          <p class="soft" style="font-size:15.5px;">${esc(cmsText('about_body'))}</p>
          <div class="grid grid-2" style="margin-top:8px;">
            <div class="card card-muted">
              <strong style="font-size:13.5px;">No Aesthetic Hierarchy</strong>
              <p class="small muted" style="margin:6px 0 0;">Minimalist, festive, streetwear, traditional, or eclectic — every identity and body type is celebrated equally.</p>
            </div>
            <div class="card card-muted">
              <strong style="font-size:13.5px;">Beginners to Enthusiasts</strong>
              <p class="small muted" style="margin:6px 0 0;">Unsure how to describe your style? Skip any quiz question and ask Sanjukta directly for warm, personal guidance.</p>
            </div>
          </div>
          <div class="row" style="margin-top:8px;">
            <button class="btn btn-accent" data-action="open-register">${esc(t('cta_start', lang))}</button>
          </div>
        </div>
      </div>
    </section>

    <!-- HOW IT WORKS -->
    <section class="pub-section" id="how">
      <div class="container">
        <div class="section-head">
          <span class="eyebrow">${esc(t('nav_how', lang))}</span>
          <h2>${esc(t('how_title', lang))}</h2>
          <p>From organising the clothes already in your closet to receiving bespoke flat-lay outfit boards crafted by hand.</p>
        </div>
        <div class="grid grid-4">
          ${[
            ['01', 'Upload Your Wardrobe', 'Photograph tops, trousers, footwear, bags, traditional wear, and accessories into your private digital closet.'],
            ['02', 'Share Your Mood', 'Complete our gentle, skippable style discovery quiz or submit a styling request with weather, comfort, and budget notes.'],
            ['03', 'Human Curation', 'Sanjukta personally reviews your garments, chats with you if needed, and composes flat-lay outfit collages in the Styling Studio.'],
            ['04', 'Wear With Confidence', 'Receive your personalised lookbook with instructions, footwear, accessories, and optional revisions.']
          ].map(([n, ti, tx]) => `
            <div class="card">
              <div class="step-num">${n}</div>
              <h3 style="font-size:23px;margin-bottom:8px;">${esc(ti)}</h3>
              <p class="small soft" style="margin:0;">${esc(tx)}</p>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <!-- SERVICES -->
    <section class="pub-section alt" id="services">
      <div class="container">
        <div class="between" style="margin-bottom:36px;">
          <div class="section-head" style="margin:0;">
            <span class="eyebrow">${esc(t('nav_services', lang))}</span>
            <h2>${esc(t('services_title', lang))}</h2>
            <p>Pricing shown independently for <strong>${esc(countries.find((c) => c.code === country)?.name || country)}</strong> — never blindly exchange-converted.</p>
          </div>
          <span class="badge badge-sage">Configured in Founder Admin</span>
        </div>
        <div class="grid grid-3">
          ${services.map((s) => {
            const pr = priceFor(s, country, countries);
            return `
            <article class="card service-card">
              <div class="service-card-img"><img src="${esc(s.image_url || '/assets/look-soft-tailoring.jpg?v=3')}" loading="lazy" decoding="async" alt="${esc(s.name)}" /></div>
              <div class="service-card-body">
                <span class="xs muted" style="text-transform:uppercase;letter-spacing:0.1em;">${s.delivery_min_days}–${s.delivery_max_days} studio days</span>
                <h3>${esc(lang === 'hi' && s.name_hi ? s.name_hi : s.name)}</h3>
                <p class="small soft" style="flex:1;">${esc(lang === 'hi' && s.description_hi ? s.description_hi : s.description)}</p>
                <div class="divider" style="margin:12px 0;"></div>
                <div class="between">
                  <span class="service-price">${esc(formatMoney(pr.amount, pr.currency, currencies))}</span>
                  <button class="btn btn-sm" data-service-detail="${esc(s.id)}">Details</button>
                </div>
              </div>
            </article>`;
          }).join('')}
        </div>
      </div>
    </section>

    <!-- RECHARGE PLANS & PRICING -->
    <section class="pub-section" id="plans">
      <div class="container">
        <div class="section-head">
          <span class="eyebrow">${esc(t('nav_plans', lang))}</span>
          <h2>${esc(t('plans_title', lang))}</h2>
          <p>${esc(t('plans_sub', lang))}</p>
        </div>
        <div class="grid grid-3">
          ${plans.map((p) => {
            const pr = priceFor(p, country, countries);
            return `
            <div class="card plan-card ${p.is_featured ? 'featured' : ''}">
              <div class="between">
                <span class="plan-days">${p.validity_days} Days Validity</span>
                ${p.is_featured ? '<span class="badge badge-accent">Most Loved</span>' : ''}
              </div>
              <h3 style="font-size:26px;margin-top:6px;">${esc(lang === 'hi' && p.name_hi ? p.name_hi : p.name)}</h3>
              <div class="plan-price">${esc(formatMoney(pr.amount, pr.currency, currencies))}</div>
              <p class="small muted" style="margin:0;">${esc(p.description)}</p>
              <ul class="plan-list">
                <li>${p.request_limit} styling ${p.request_limit === 1 ? 'request' : 'requests'} · ${p.revision_limit} ${p.revision_limit === 1 ? 'revision' : 'revisions'}</li>
                <li>Up to ${p.collection_limit} wardrobe collections</li>
                ${(p.benefits || []).map((b) => `<li>${esc(b)}</li>`).join('')}
              </ul>
              <button class="btn ${p.is_featured ? 'btn-accent' : 'btn-primary'} btn-block" data-action="open-register">${esc(t('cta_start', lang))}</button>
            </div>`;
          }).join('')}
        </div>
        ${packs.length ? `
          <div style="margin-top:28px;">
            <span class="eyebrow">Optional Add-On Service Packs</span>
            <div class="grid grid-2">
              ${packs.map((pk) => {
                const pr = priceFor(pk, country, countries);
                return `<div class="card card-muted between">
                  <div>
                    <h4 style="font-size:22px;">${esc(pk.name)}</h4>
                    <p class="small muted" style="margin:2px 0 0;">${esc(pk.description)}</p>
                  </div>
                  <div class="row"><strong>${esc(formatMoney(pr.amount, pr.currency, currencies))}</strong></div>
                </div>`;
              }).join('')}
            </div>
          </div>` : ''}
        <p class="xs muted" style="margin-top:16px;">Supported payment methods in ${esc(countries.find((c) => c.code === country)?.name || country)}: <strong>${esc((countries.find((c) => c.code === country)?.payment_methods || ['card']).join(' · ').toUpperCase())}</strong>. Sandbox mode is clearly labelled until live Razorpay/Stripe keys are configured.</p>
      </div>
    </section>

    <!-- STYLING EXAMPLES -->
    <section class="pub-section alt" id="examples">
      <div class="container">
        <div class="section-head">
          <span class="eyebrow">${esc(t('nav_looks', lang))}</span>
          <h2>${esc(t('looks_title', lang))}</h2>
          <p>Sample editorial lookbooks created strictly by our studio — customer wardrobe photos are never displayed here without separate, explicit, revocable consent.</p>
        </div>
        <div class="grid grid-3">
          ${samples.map((l) => `
            <article class="look-card">
              <div class="look-img"><img src="${esc(l.collage_url)}" loading="lazy" decoding="async" alt="${esc(l.title)}" /></div>
              <div class="look-body">
                <h3>${esc(l.title)}</h3>
                <p class="small soft" style="margin:6px 0 10px;">${esc(l.styling_instructions)}</p>
                <span class="xs muted"><em>“${esc(l.founder_comments)}”</em></span>
              </div>
            </article>
          `).join('')}
        </div>
      </div>
    </section>

    <!-- TESTIMONIALS -->
    <section class="pub-section" id="reviews">
      <div class="container">
        <div class="section-head">
          <span class="eyebrow">Client Stories</span>
          <h2>${esc(t('reviews_title', lang))}</h2>
        </div>
        <div class="grid grid-3">
          ${reviews.length ? reviews.map((r) => `
            <div class="card">
              <div style="color:var(--gold);letter-spacing:2px;margin-bottom:10px;">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div>
              <p class="soft" style="font-style:italic;margin:0 0 14px;">“${esc(r.public_review)}”</p>
              <div class="xs muted"><strong>${esc(r.author_name)}</strong> · ${esc(r.country)}</div>
            </div>
          `).join('') : `<div class="card card-muted" style="grid-column:1/-1;text-align:center;padding:36px 24px;">
            <p class="soft" style="margin:0;">Our first client reviews will appear here as soon as they are approved inside the Founder Dashboard.</p>
          </div>`}
        </div>
      </div>
    </section>

    <!-- FAQS -->
    <section class="pub-section alt" id="faqs">
      <div class="container" style="max-width:860px;">
        <div class="section-head">
          <span class="eyebrow">Questions</span>
          <h2>${esc(t('faq_title', lang))}</h2>
        </div>
        <div>
          ${faqs.map((f, i) => `
            <div class="faq-item ${i === 0 ? 'open' : ''}">
              <button class="faq-q" data-faq="${i}"><span>${esc(f.q)}</span><span class="muted">+</span></button>
              <div class="faq-a">${esc(f.a)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <!-- CONTACT -->
    <section class="pub-section" id="contact">
      <div class="container grid grid-2" style="align-items:center;gap:40px;">
        <div>
          <span class="eyebrow">${esc(t('nav_contact', lang))}</span>
          <h2 style="font-size:40px;margin-bottom:12px;">${esc(t('contact_title', lang))}</h2>
          <p class="soft">Have a question about styling beginner support, international currencies, gifting, or private wardrobes? Reach us directly.</p>
          <p class="small"><strong>Email:</strong> ${esc(cmsText('contact_email', 'paulsanjukta141@gmail.com'))}</p>
          <p class="small"><strong>Studio Hours:</strong> Mon–Sat · ${esc(bootstrap?.availability?.start_hour || '10:00')}–${esc(bootstrap?.availability?.end_hour || '19:00')} (${esc(bootstrap?.availability?.timezone || 'Asia/Kolkata')})</p>
          <div class="row" style="margin-top:18px;">
            <button class="btn btn-primary" data-action="open-register">${esc(t('create_account', lang))}</button>
            <button class="btn" data-action="open-login">${esc(t('sign_in', lang))}</button>
          </div>
        </div>
        <div class="card">
          <h3 style="font-size:26px;margin-bottom:12px;">Quick Note to the Studio</h3>
          <form id="contact-form" class="stack">
            <div class="field"><label>Your Name</label><input class="input" required name="name" placeholder="Full name" /></div>
            <div class="field"><label>Email</label><input class="input" type="email" required name="email" placeholder="you@example.com" /></div>
            <div class="field"><label>Message</label><textarea class="input" required name="message" placeholder="Tell us what you're curious about..."></textarea></div>
            <button type="submit" class="btn btn-accent">Send Inquiry</button>
            <span class="xs muted">Live email dispatch activates once RESEND_API_KEY / SMTP credentials are configured.</span>
          </form>
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <div class="brand-name" style="color:#FAF7F2;margin-bottom:6px;">${esc(t('brand', lang))}</div>
          <p class="small" style="color:#B9AFA2;max-width:300px;">${esc(t('tagline', lang))} Human-led international personal styling — thoughtful, private, and built around your confidence.</p>
        </div>
        <div class="stack" style="gap:8px;">
          <strong class="xs" style="letter-spacing:0.14em;text-transform:uppercase;color:var(--gold);">Studio</strong>
          <a href="#about">${esc(t('nav_about', lang))}</a>
          <a href="#services">${esc(t('nav_services', lang))}</a>
          <a href="#plans">${esc(t('nav_plans', lang))}</a>
          <a href="#examples">${esc(t('nav_looks', lang))}</a>
        </div>
        <div class="stack" style="gap:8px;">
          <strong class="xs" style="letter-spacing:0.14em;text-transform:uppercase;color:var(--gold);">Legal & Trust</strong>
          <a href="#" data-legal="privacy">${esc(t('privacy_title', lang))}</a>
          <a href="#" data-legal="terms">${esc(t('terms_title', lang))}</a>
          <a href="#faqs">${esc(t('nav_faqs', lang))}</a>
        </div>
        <div class="stack" style="gap:8px;">
          <strong class="xs" style="letter-spacing:0.14em;text-transform:uppercase;color:var(--gold);">Contact</strong>
          <a href="mailto:paulsanjukta141@gmail.com">paulsanjukta141@gmail.com</a>
          <span class="xs" style="color:#B9AFA2;">Studio Hours: Mon–Sat, 10:00–19:00 IST</span>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© ${new Date().getFullYear()} PassionforFashionbySanjukta. All rights reserved.</span>
        <span>Zero AI styling · Customer photos strictly private by default.</span>
      </div>
    </div>
  </footer>
  `;
}

export function bindPublicEvents(root, state, handlers) {
  root.querySelector('#pub-country')?.addEventListener('change', (e) => handlers.setCountry(e.target.value));
  root.querySelector('#pub-lang-toggle')?.addEventListener('click', () => handlers.toggleLang());
  root.querySelectorAll('[data-action="open-login"]').forEach((el) => el.onclick = () => handlers.openAuth('login'));
  root.querySelectorAll('[data-action="open-register"]').forEach((el) => el.onclick = () => handlers.openAuth('register'));
  root.querySelectorAll('[data-action="enter-app"]').forEach((el) => el.onclick = () => handlers.enterApp());

  root.querySelectorAll('[data-faq]').forEach((btn) => {
    btn.onclick = () => btn.parentElement.classList.toggle('open');
  });

  root.querySelectorAll('[data-service-detail]').forEach((btn) => {
    btn.onclick = () => {
      const s = (state.bootstrap?.services || []).find((x) => x.id === btn.dataset.serviceDetail);
      if (!s) return;
      const pr = priceFor(s, state.country, state.bootstrap?.countries || []);
      openModal(s.name, `
        <img src="${esc(s.image_url || '/assets/look-soft-tailoring.jpg?v=3')}" alt="${esc(s.name)}" style="width:100%;height:220px;object-fit:cover;object-position:center 22%;border-radius:8px;margin-bottom:16px;" />
        <p class="soft">${esc(s.description)}</p>
        <div class="divider"></div>
        <h4 style="font-size:20px;margin-bottom:8px;">What's Included</h4>
        <ul class="plan-list" style="margin-top:0;">${(s.inclusions || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
        <p class="small muted"><strong>Estimated delivery:</strong> ${s.delivery_min_days}–${s.delivery_max_days} studio days · <strong>Eligibility:</strong> ${esc(s.eligibility)}</p>
        <div class="between" style="margin-top:16px;">
          <strong style="font-family:var(--font-serif);font-size:32px;">${esc(formatMoney(pr.amount, pr.currency, state.bootstrap?.currencies || []))}</strong>
          <button class="btn btn-primary" id="svc-modal-cta">Book with an Account</button>
        </div>
      `, {
        onMount: (close) => {
          document.getElementById('svc-modal-cta').onclick = () => { close(); handlers.openAuth('register'); };
        }
      });
    };
  });

  root.querySelectorAll('[data-legal]').forEach((a) => {
    a.onclick = (e) => {
      e.preventDefault();
      const isPrivacy = a.dataset.legal === 'privacy';
      openModal(isPrivacy ? 'Privacy Policy' : 'Terms & Conditions', isPrivacy ? `
        <div class="stack small soft">
          <p><strong>Private by Default:</strong> All digital wardrobes, garment photographs, styling requests, and conversations are strictly private to you and your assigned human stylist.</p>
          <p><strong>No Unconsented Marketing:</strong> Your photographs are never displayed publicly or in portfolios without separate, explicit, revocable consent inside Account & Privacy settings. Consent is never a condition of receiving styling.</p>
          <p><strong>No Required Measurements:</strong> Body measurements are never required at registration.</p>
          <p><strong>Younger Customers:</strong> Customers under 18 require guardian consent confirmation and contact details.</p>
          <p><strong>Data Rights:</strong> Export your data or permanently delete your account anytime in Settings.</p>
        </div>
      ` : `
        <div class="stack small soft">
          <p><strong>Human-Led Styling:</strong> PassionforFashionbySanjukta provides personalised styling crafted by real stylists — no automated AI recommendations.</p>
          <p><strong>Recharge Validity:</strong> Plans operate on flexible configured validity windows (e.g., 7, 14, 22, 28, 56, 84 days). Expired plans preserve your account, lookbooks, saved outfits, and purchase history; only new paid styling requests require a fresh recharge.</p>
          <p><strong>Payments:</strong> Raw card details are never stored. Live payments are processed through tokenised provider checkouts (Razorpay / Stripe) with webhook verification.</p>
          <p><strong>Delivery Estimates:</strong> Scheduled dates respect the founder's configured working hours, blocked dates, and active capacity.</p>
        </div>
      `);
    };
  });

  root.querySelector('#contact-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    openModal('Inquiry Received', `<p class="soft">Thank you for reaching out! Live email routing activates once <code>RESEND_API_KEY</code> is added to the backend configuration. In the meantime, create a free account to message Sanjukta directly inside the platform.</p>`);
    e.target.reset();
  });
}
