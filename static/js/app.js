/* ═══════════════════════════════════════════════════════════
   MediGuide — Frontend Application
   ═══════════════════════════════════════════════════════════ */

// ── State ─────────────────────────────────────────────────────
const selected = new Set();

// ── DOM Refs ──────────────────────────────────────────────────
const searchInput   = document.getElementById('searchInput');
const symptomGrid   = document.getElementById('symptomGrid');
const selectedChips = document.getElementById('selectedChips');
const selCount      = document.getElementById('selCount');
const selBadge      = document.getElementById('selBadge');
const analyzeBtn    = document.getElementById('analyzeBtn');
const resultsSection= document.getElementById('resultsSection');
const loadingWrap   = document.getElementById('loadingWrap');
const resultsContent= document.getElementById('resultsContent');

// ── Toggle Symptom ─────────────────────────────────────────────
function toggleSym(btn) {
  const id    = btn.dataset.id;
  const label = btn.textContent.trim();

  if (selected.has(id)) {
    selected.delete(id);
    btn.classList.remove('active');
  } else {
    selected.add(id);
    btn.classList.add('active');
  }
  renderChips();
  updateCounts();
}

function removeSymptom(id) {
  selected.delete(id);
  const btn = document.querySelector(`.sym-btn[data-id="${id}"]`);
  if (btn) btn.classList.remove('active');
  renderChips();
  updateCounts();
}

function renderChips() {
  if (selected.size === 0) {
    selectedChips.innerHTML = '<p class="chips-empty">Click symptoms on the left to add them here…</p>';
    return;
  }
  selectedChips.innerHTML = '';
  selected.forEach(id => {
    const btn   = document.querySelector(`.sym-btn[data-id="${id}"]`);
    const label = btn ? btn.textContent.trim() : id.replace(/_/g,' ');
    const chip  = document.createElement('div');
    chip.className = 'chip-item';
    chip.innerHTML = `${label} <span class="chip-x" onclick="removeSymptom('${id}')">✕</span>`;
    selectedChips.appendChild(chip);
  });
}

function updateCounts() {
  const n = selected.size;
  selBadge.textContent = n;
  // Find total from the search-count element's current text
  const total = selCount.textContent.split('/')[1]?.trim() || '132';
  selCount.textContent = `${n} / ${total}`;
}

function clearAll() {
  selected.clear();
  document.querySelectorAll('.sym-btn.active').forEach(b => b.classList.remove('active'));
  renderChips();
  updateCounts();
  resultsSection.style.display = 'none';
}

// ── Search Filter ──────────────────────────────────────────────
searchInput.addEventListener('input', () => {
  const q = searchInput.value.toLowerCase().trim();
  document.querySelectorAll('.sym-btn').forEach(btn => {
    const match = btn.textContent.toLowerCase().includes(q) || btn.dataset.id.toLowerCase().includes(q);
    btn.classList.toggle('hidden', q.length > 0 && !match);
  });
});

// Enter key → select first visible symptom
searchInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') {
    const first = document.querySelector('.sym-btn:not(.hidden)');
    if (first) { first.click(); searchInput.value = ''; searchInput.dispatchEvent(new Event('input')); }
  }
});

// ── Run Prediction ─────────────────────────────────────────────
async function runPredict() {
  if (selected.size < 2) {
    showToast('⚠️ Please select at least 2 symptoms.', 'warn');
    return;
  }

  // Show results section with loading
  resultsSection.style.display = 'block';
  loadingWrap.style.display    = 'flex';
  resultsContent.style.display = 'none';
  resultsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });

  analyzeBtn.disabled    = true;
  analyzeBtn.innerHTML   = '🔄 Analyzing…';

  try {
    const res  = await fetch('/predict', {
      method : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body   : JSON.stringify({ symptoms: Array.from(selected) }),
    });
    const data = await res.json();

    if (!res.ok || data.error) {
      showToast('❌ ' + (data.error || 'Prediction failed.'), 'error');
      resultsSection.style.display = 'none';
      return;
    }

    await sleep(800); // slight delay for UX
    loadingWrap.style.display    = 'none';
    resultsContent.style.display = 'block';
    renderResults(data);

  } catch (err) {
    showToast('❌ Network error — is the Flask server running on port 5000?', 'error');
    resultsSection.style.display = 'none';
  } finally {
    analyzeBtn.disabled  = false;
    analyzeBtn.innerHTML = '<span>🔬</span> Analyze Symptoms';
  }
}

// ── Render Results ─────────────────────────────────────────────
function renderResults(d) {
  // ─ Primary card ─
  document.getElementById('pcIcon').textContent = d.icon || '🏥';
  document.getElementById('pcName').textContent = d.primary;

  const sevEl = document.getElementById('pcSev');
  sevEl.textContent  = '⚡ Severity: ' + (d.severity_label || 'Unknown');
  sevEl.className    = 'pc-sev ' + (d.severity_label || '').toLowerCase();

  const fill = document.getElementById('pcFill');
  fill.style.width = '0%';
  setTimeout(() => { fill.style.width = Math.min(d.confidence, 100) + '%'; }, 60);
  document.getElementById('pcPct').textContent = d.confidence.toFixed(1) + '%';

  document.getElementById('scoreNum').textContent = d.symptom_score || 0;

  // Other predictions
  const op = document.getElementById('otherPreds');
  op.innerHTML = '';
  if (d.other_predictions && d.other_predictions.length) {
    const label = document.createElement('div');
    label.style.cssText = 'font-size:.7rem;color:rgba(255,255,255,.35);text-transform:uppercase;letter-spacing:.08em;margin-bottom:.4rem;';
    label.textContent = 'Other possibilities';
    op.appendChild(label);
    d.other_predictions.forEach(p => {
      op.innerHTML += `
        <div class="other-item">
          <div class="oi-name">${p.disease}</div>
          <div class="oi-bar"><div class="oi-fill" style="width:${p.confidence}%"></div></div>
          <div class="oi-pct">${p.confidence.toFixed(1)}%</div>
        </div>`;
    });
  }

  // ─ Overview tab ─
  document.getElementById('ovDesc').textContent = d.description || '—';
  const ovPrec = document.getElementById('ovPrec');
  ovPrec.innerHTML = '';
  (d.precautions || []).slice(0, 4).forEach(p => {
    const li = document.createElement('li'); li.textContent = p; ovPrec.appendChild(li);
  });

  // ─ Medications tab ─
  const mg = document.getElementById('medGrid');
  mg.innerHTML = '';
  (d.medications || []).forEach(m => {
    mg.innerHTML += `<div class="pill pill-med">${m}</div>`;
  });
  if (!d.medications?.length) mg.innerHTML = '<p style="color:var(--txt3)">No medication data available.</p>';

  // ─ Diet tab ─
  const dg = document.getElementById('dietGrid');
  dg.innerHTML = '';
  (d.diet || []).forEach(item => {
    dg.innerHTML += `<div class="pill pill-diet">${item}</div>`;
  });
  if (!d.diet?.length) dg.innerHTML = '<p style="color:var(--txt3)">No diet data available.</p>';

  // ─ Workout tab ─
  const wl = document.getElementById('workoutList');
  wl.innerHTML = '';
  (d.workout || []).forEach((w, i) => {
    wl.innerHTML += `
      <div class="workout-item" style="animation-delay:${i*0.05}s">
        <div class="wi-num">${i + 1}</div>
        <div class="wi-text">${w}</div>
      </div>`;
  });
  if (!d.workout?.length) wl.innerHTML = '<p style="color:var(--txt3)">No workout data available.</p>';

  // ─ Precautions tab ─
  const icons = ['🚫','💧','🏠','👨‍⚕️','🧴','🥗','😷','🛏️','🚰','🌡️'];
  const pg = document.getElementById('precGrid');
  pg.innerHTML = '';
  (d.precautions || []).forEach((p, i) => {
    pg.innerHTML += `
      <div class="prec-card" style="animation-delay:${i*0.05}s">
        <div class="prec-icon">${icons[i % icons.length]}</div>
        <div class="prec-text">${p}</div>
      </div>`;
  });
  if (!d.precautions?.length) pg.innerHTML = '<p style="color:var(--txt3)">No precaution data available.</p>';

  // ─ Doctor tab ─
  document.getElementById('specName').textContent = d.specialist || 'General Physician';
  const links = d.doctor_links || {};
  setHref('p-practo',   links.practo);
  setHref('p-1mg',      links['1mg']);
  setHref('p-apollo',   links.apollo);
  setHref('p-justdial', links.justdial);
  setHref('p-bajaj',    links.bajaj);

  // Emergency
  const criticals = ['Paralysis (brain hemorrhage)', 'Heart attack'];
  document.getElementById('emergAlert').style.display =
    criticals.includes(d.primary) ? 'flex' : 'none';

  // Reset to overview tab
  switchTabById('overview');
}

// ── Tab Navigation ─────────────────────────────────────────────
function switchTab(btn) {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
  btn.classList.add('active');
  document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
}
function switchTabById(id) {
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === id));
  document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.id === 'tab-' + id));
}

function newCheck() {
  resultsSection.style.display = 'none';
  document.getElementById('checker').scrollIntoView({ behavior: 'smooth' });
}

// ── Helpers ────────────────────────────────────────────────────
function setHref(id, href) {
  const el = document.getElementById(id);
  if (el && href) el.href = href;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function showToast(msg, type = 'info') {
  const t = document.createElement('div');
  const map = {
    info : ['#e0faf6','#14b8a6','#065f46'],
    warn : ['#fefce8','#ca8a04','#78350f'],
    error: ['#fff1f2','#f43f5e','#881337'],
  };
  const [bg, border, color] = map[type] || map.info;
  t.style.cssText = `
    position:fixed;bottom:24px;left:50%;transform:translateX(-50%);
    background:${bg};border:1.5px solid ${border};color:${color};
    padding:12px 24px;border-radius:12px;font-size:.88rem;font-weight:700;
    z-index:9999;box-shadow:0 8px 32px rgba(0,0,0,.12);white-space:nowrap;
    animation:fadeIn .3s ease;
  `;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

// ── Init ───────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  updateCounts();
});
