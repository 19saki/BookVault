/* Depth tracker — daily open-time levels inspired by token-usage viz */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'bookvault_depth_sessions';
  const HEARTBEAT_MS = 15000;

  function pad(n) { return String(n).padStart(2, '0'); }
  function dayKey(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function save(map) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  }

  function minutesToLevel(mins) {
    if (mins <= 0) return 0;
    if (mins < 5) return 1;
    if (mins < 15) return 2;
    if (mins < 40) return 3;
    return 4;
  }

  function createDepth(api = {}) {
    let map = load();
    let timer = null;
    let active = false;
    let sessionStarted = Date.now();

    function addMs(ms) {
      if (ms <= 0) return;
      const key = dayKey();
      const cur = map[key] || { ms: 0, opens: 0 };
      cur.ms += ms;
      map[key] = cur;
      save(map);
      api.onChange?.(exportData());
    }

    function tick() {
      if (!active || document.visibilityState !== 'visible') return;
      addMs(HEARTBEAT_MS);
    }

    function start() {
      if (active) return;
      active = true;
      sessionStarted = Date.now();
      const key = dayKey();
      const cur = map[key] || { ms: 0, opens: 0 };
      cur.opens += 1;
      map[key] = cur;
      save(map);
      timer = setInterval(tick, HEARTBEAT_MS);
    }

    function pauseFlush() {
      if (!active) return;
      const elapsed = Date.now() - sessionStarted;
      // leftover since last heartbeat (approx)
      addMs(Math.min(elapsed % HEARTBEAT_MS, HEARTBEAT_MS));
      sessionStarted = Date.now();
    }

    function stop() {
      pauseFlush();
      active = false;
      clearInterval(timer);
      timer = null;
    }

    function exportData() {
      return {
        type: 'bookvault-depth',
        exportedAt: new Date().toISOString(),
        days: map,
      };
    }

    function importData(payload) {
      if (!payload || typeof payload !== 'object') return false;
      const days = payload.days || payload;
      if (!days || typeof days !== 'object') return false;
      map = days;
      save(map);
      return true;
    }

    function series(daysBack = 90) {
      const out = [];
      const now = new Date();
      for (let i = daysBack - 1; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
        const key = dayKey(d);
        const ms = map[key]?.ms || 0;
        const mins = Math.round(ms / 60000);
        out.push({
          key,
          date: d,
          ms,
          minutes: mins,
          opens: map[key]?.opens || 0,
          level: minutesToLevel(mins),
          label: `${d.getMonth() + 1}/${d.getDate()}`,
        });
      }
      return out;
    }

    function render(container, { daysBack = 90 } = {}) {
      const data = series(daysBack);
      const totalMin = data.reduce((s, d) => s + d.minutes, 0);
      const today = data[data.length - 1];
      const maxMin = Math.max(1, ...data.map(d => d.minutes));

      // Group by month for labels
      const months = [];
      data.forEach((d, i) => {
        const m = d.date.getMonth();
        if (!months.length || months[months.length - 1].month !== m) {
          months.push({ month: m, index: i, label: `${d.date.getMonth() + 1}月` });
        }
      });

      container.innerHTML = `
        <div class="depth-view">
          <header class="depth-header">
            <div>
              <h2 class="depth-title">使用深度</h2>
              <p class="depth-period">按每日打开 BookVault 的时长累计 · 近 ${daysBack} 天</p>
            </div>
            <div class="depth-stats">
              <div class="depth-stat">
                <span class="depth-stat-val">${today.minutes}<small>分</small></span>
                <span class="depth-stat-label">今日</span>
              </div>
              <div class="depth-stat">
                <span class="depth-stat-val">${totalMin}<small>分</small></span>
                <span class="depth-stat-label">合计</span>
              </div>
              <div class="depth-stat">
                <span class="depth-stat-val">L${today.level}</span>
                <span class="depth-stat-label">今日层级</span>
              </div>
            </div>
          </header>

          <div class="depth-chart" id="depth-chart" tabindex="0" aria-label="深度柱状图">
            <div class="depth-month-labels">
              ${months.map(m => `<span style="grid-column:${m.index + 1}">${m.label}</span>`).join('')}
            </div>
            <div class="depth-bars" style="--cols:${data.length}">
              ${data.map(d => {
                const h = d.minutes ? Math.max(8, Math.round((d.minutes / maxMin) * 100)) : 4;
                return `<button type="button" class="depth-bar level-${d.level}" data-key="${d.key}"
                  style="--h:${h}%" title="${d.key} · ${d.minutes} 分钟 · ${d.opens} 次打开"
                  aria-label="${d.key} ${d.minutes}分钟"></button>`;
              }).join('')}
            </div>
            <div class="depth-tooltip" id="depth-tooltip" hidden></div>
          </div>

          <div class="depth-legend">
            <span>深度层级</span>
            <span class="depth-swatch level-0"></span><span>无</span>
            <span class="depth-swatch level-1"></span><span>&lt;5m</span>
            <span class="depth-swatch level-2"></span><span>&lt;15m</span>
            <span class="depth-swatch level-3"></span><span>&lt;40m</span>
            <span class="depth-swatch level-4"></span><span>40m+</span>
          </div>

          <div class="depth-footer">
            <button type="button" class="data-btn" id="depth-export">导出深度 JSON</button>
            <button type="button" class="data-btn data-btn-danger" id="depth-clear">清空深度记录</button>
          </div>
        </div>`;

      const tip = container.querySelector('#depth-tooltip');
      container.querySelectorAll('.depth-bar').forEach(bar => {
        bar.addEventListener('mouseenter', e => {
          const d = data.find(x => x.key === bar.dataset.key);
          if (!d) return;
          tip.hidden = false;
          tip.innerHTML = `<strong>${d.key}</strong><span>${d.minutes} 分钟 · ${d.opens} 次打开 · L${d.level}</span>`;
          const rect = bar.getBoundingClientRect();
          const host = container.querySelector('.depth-chart').getBoundingClientRect();
          tip.style.left = Math.min(host.width - 160, Math.max(8, rect.left - host.left - 40)) + 'px';
          tip.style.top = Math.max(8, rect.top - host.top - 52) + 'px';
        });
        bar.addEventListener('mouseleave', () => { tip.hidden = true; });
      });
      container.querySelector('#depth-export')?.addEventListener('click', () => {
        api.onExport?.(exportData());
      });
      container.querySelector('#depth-clear')?.addEventListener('click', () => {
        map = {};
        save(map);
        render(container, { daysBack });
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') pauseFlush();
      else sessionStarted = Date.now();
    });

    return { start, stop, render, exportData, importData, series };
  }

  global.BookVaultDepth = { createDepth, minutesToLevel };
})(window);
