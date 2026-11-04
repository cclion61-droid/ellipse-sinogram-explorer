(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const NS = 'http://www.w3.org/2000/svg';
  const DEFAULT_CASE = 'angled_L_05__base';
  const METHODS = ['slsqp', 'tv', 'dart'];
  const FAMILIES = { L: '直角 L 型', angled_L: '非直角 L 型', U: 'U 型', wave: '波浪形', lightning: '閃電形', convex: '凸曲邊近似', stairs: '階梯形', extreme: '極端薄形' };
  const FILTERS = [
    { id: 'family', key: r => r.family, label: v => FAMILIES[v] || v },
    { id: 'shape', key: r => r.shape_id, label: shapeLabel },
    { id: 'views', key: r => r.n_views, label: v => v + ' 個方向' },
    { id: 'spacing', key: r => r.detector_spacing, label: v => v + ' ≈ ' + format(rational(v), 4) },
    { id: 'angle-config', key: r => r.angle_config, label: angleLabel },
    { id: 'noise', key: r => r.eta, label: v => Number(v) === 0 ? '0 · 無雜訊' : v }
  ];
  const cache = new Map();
  let records = [], manifest = null, selected = null, currentData = null, requestEpoch = 0;
  let refinements = new Map(), selectedVersion = 'original';

  function rational(value) {
    if (value === null || value === undefined || value === '') return NaN;
    if (typeof value === 'number') return value;
    const parts = String(value).split('/').map(Number);
    return parts.length === 2 ? parts[0] / parts[1] : Number(value);
  }
  function format(value, digits = 6) {
    const n = rational(value);
    if (!Number.isFinite(n)) return '未定義';
    if (n === 0) return '0';
    return Number(n.toPrecision(digits)).toString();
  }
  function angleLabel(value) {
    const labels = {
      with_axis: '含座標軸方向', without_axis: '不含座標軸方向',
      axis_including: '含座標軸方向', no_axis8: '不含座標軸方向',
      includes_axis: '含座標軸方向', excludes_axis: '不含座標軸方向',
      standard: '標準角度配置', axis: '含座標軸方向', no_axis: '不含座標軸方向',
      fixed_rational_4: '固定 4 方向（含座標軸）', fixed_rational_8: '固定 8 方向（含座標軸）',
      equispaced_12_rational: '近等角 12 方向（有理法向）', offset_equispaced_8_rational: '錯開座標軸的 8 方向'
    };
    return labels[value] || value;
  }
  function shapeLabel(value) {
    const count = records.filter(record => record.shape_id === value).length;
    return value + (count > 1 ? ' · 多掃描條件' : ' · 基準條件');
  }
  function make(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function svg(tag, attributes, parent) {
    const element = document.createElementNS(NS, tag);
    Object.entries(attributes || {}).forEach(([key, value]) => element.setAttribute(key, value));
    if (parent) parent.append(element);
    return element;
  }
  function announce(message, error = false, retry) {
    const status = $('load-status');
    status.classList.toggle('is-error', error);
    status.replaceChildren(document.createTextNode(message));
    if (retry) {
      const button = make('button', '重試');
      button.type = 'button';
      button.addEventListener('click', retry);
      status.append(button);
    }
  }
  function key(record, filter) { return String(filter.key(record)); }

  // Each downstream selector is derived from the selected upstream prefix.
  // There are no interpolated or silently substituted measurement combinations.
  function rebuildFilters(target) {
    let candidates = records;
    for (const filter of FILTERS) {
      const el = $(filter.id);
      const wanted = target ? key(target, filter) : el.value;
      const values = [...new Set(candidates.map(r => key(r, filter)))];
      if (filter.id === 'views' || filter.id === 'noise') values.sort((a, b) => Number(a) - Number(b));
      if (filter.id === 'spacing') values.sort((a, b) => rational(b) - rational(a));
      el.replaceChildren(...values.map(value => new Option(filter.label(value), value)));
      el.value = values.includes(wanted) ? wanted : values[0];
      el.disabled = false;
      candidates = candidates.filter(r => key(r, filter) === el.value);
    }
    return candidates[0];
  }

  const PLOT = { x: 55, y: 16, size: 294, minimum: -1.02, maximum: 1.02 };
  function point([x, y]) {
    const scale = PLOT.size / (PLOT.maximum - PLOT.minimum);
    return [PLOT.x + (Number(x) - PLOT.minimum) * scale, PLOT.y + (PLOT.maximum - Number(y)) * scale];
  }
  function geometryPath(geometry) {
    if (!geometry) return '';
    if (geometry.type === 'GeometryCollection') return (geometry.geometries || []).map(geometryPath).join(' ');
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
    return polygons.flatMap(polygon => polygon.map(ring => {
      if (!ring.length) return '';
      return ring.map((p, i) => (i ? 'L' : 'M') + point(p).map(v => Number(v.toFixed(5))).join(' ')).join(' ') + ' Z';
    })).join(' ');
  }
  function plot(method, geometry, truth, placeholder) {
    const root = $('plot-' + method);
    root.replaceChildren();
    const clipId = 'clip-' + method;
    const clip = svg('clipPath', { id: clipId }, svg('defs', {}, root));
    svg('rect', { x: PLOT.x, y: PLOT.y, width: PLOT.size, height: PLOT.size }, clip);
    for (const tick of [-1, -.5, 0, .5, 1]) {
      const [x, y] = point([tick, tick]);
      svg('line', { x1: x, y1: PLOT.y, x2: x, y2: PLOT.y + PLOT.size, class: 'grid-line' }, root);
      svg('line', { x1: PLOT.x, y1: y, x2: PLOT.x + PLOT.size, y2: y, class: 'grid-line' }, root);
      if (Number.isInteger(tick)) {
        svg('text', { x, y: PLOT.y + PLOT.size + 20, 'text-anchor': 'middle', class: 'axis-label' }, root).textContent = tick;
        svg('text', { x: PLOT.x - 11, y: y + 3.5, 'text-anchor': 'end', class: 'axis-label' }, root).textContent = tick;
      }
    }
    svg('rect', { x: PLOT.x, y: PLOT.y, width: PLOT.size, height: PLOT.size, class: 'plot-border' }, root);
    const group = svg('g', { 'clip-path': 'url(#' + clipId + ')' }, root);
    const path = geometryPath(geometry);
    if (path) svg('path', { d: path, class: 'shape', 'fill-rule': 'evenodd' }, group);
    if (truth && method !== 'truth' && $('truth-overlay').checked) svg('path', { d: geometryPath(truth), class: 'truth-overlay', 'fill-rule': 'evenodd' }, group);
    if (placeholder) svg('text', { x: 202, y: 165, 'text-anchor': 'middle', class: 'axis-label' }, root).textContent = placeholder;
  }

  function renderMetric(name, result) {
    const metric = $('metrics-' + name), badge = $('status-' + name);
    metric.replaceChildren();
    badge.classList.remove('is-warning');
    if (!result || result.status !== 'complete') {
      const state = result?.status === 'failed' ? '計算失敗' : '尚未完成';
      badge.textContent = state;
      badge.classList.add('is-warning');
      metric.append(make('p', result?.message || state + '，不以其他條件的結果替代。'));
      return;
    }
    const area = rational(result.area_error_percent);
    badge.textContent = name === 'slsqp' && Number.isInteger(result.pieces) ? result.pieces + ' 個凸片' : '已完成';
    if (Number.isFinite(area) && area > 100) {
      badge.textContent = '面積誤差 > 100%';
      badge.classList.add('is-warning');
    }
    if (result.empty_boundary) {
      badge.textContent = '空重建';
      badge.classList.add('is-warning');
    }
    const areaRow = make('div', undefined, 'area-row');
    areaRow.append(make('span', '相對對稱差面積', 'metric-label'));
    const value = make('strong', format(area), 'area-value');
    if (Number.isFinite(area)) value.append(make('small', '%'));
    areaRow.append(value);
    metric.append(areaRow);
    metric.append(make('p', 'Hausdorff · 浮點取樣包圍', 'bounds-title'));
    const bounds = make('div', undefined, 'bounds');
    bounds.append(make('span', '下估 ' + format(result.Hausdorff_lower, 5)), make('span', '上估 ' + format(result.Hausdorff_upper, 5)));
    metric.append(bounds);
  }
  function renderPlots() {
    if (!currentData) return;
    const truth = currentData.truth?.geometry;
    plot('truth', truth, null, truth ? '' : '原始輪廓未提供');
    for (const name of METHODS) {
      const method = currentData.methods?.[name];
      plot(name, method?.geometry, truth, geometryPath(method?.geometry) ? '' : method?.empty_boundary ? '空重建；邊界距離未定義' : '沒有可顯示的重建輪廓');
      renderMetric(name, method);
    }
  }
  function addDefinition(list, label, value) {
    list.append(make('dt', label), make('dd', value));
  }
  function renderProvenance(record, data) {
    const root = $('provenance'), list = make('dl');
    const measurement = data.measurement || {};
    root.replaceChildren();
    addDefinition(list, '案例', record.case);
    addDefinition(list, '圖庫版本', manifest.version || '未提供');
    addDefinition(list, '結果版本', selectedVersion === 'refined' ? '追加精修（額外運算）' : '原版');
    addDefinition(list, '輸入 SHA-256', measurement.input_sha256 || record.input_sha256 || '未提供');
    const normals = measurement.normals || [];
    const degrees = normals.map(([x, y]) => (Math.atan2(rational(y), rational(x)) * 180 / Math.PI + 180) % 180);
    addDefinition(list, '量測法向角度', degrees.length ? degrees.map(v => format(v, 6) + '°').join('、') : '請參閱本例 JSON');
    const detectors = measurement.detectors || [];
    addDefinition(list, '探測器', record.n_detectors + ' 個；Δs = ' + record.detector_spacing + (detectors.length ? '；範圍 [' + detectors[0] + ', ' + detectors[detectors.length - 1] + ']' : ''));
    for (const name of METHODS) {
      const method = data.methods?.[name];
      if (!method) continue;
      const title = { slsqp: 'SLSQP', tv: 'TV', dart: 'DART reference' }[name];
      addDefinition(list, title, '量測 MSE ' + format(method.MSE) + '；保存的運算時間 ' + format(method.seconds, 5) + ' 秒');
    }
    root.append(list);
    if (selectedVersion === 'refined') {
      root.append(make('p', '本例凸片結果經追加搜尋與精修；使用相同原始量測，運算成本高於原版。TV 與 DART 為保存的原比較結果。'));
      if (data.refinement) {
        const r = data.refinement, extra = make('dl');
        if (r.additional_work !== undefined) addDefinition(extra, '追加幾何工作', format(r.additional_work, 8));
        if (r.seconds !== undefined) addDefinition(extra, '追加耗時', format(r.seconds, 6) + ' 秒');
        if (r.global_objective_lower !== undefined) addDefinition(extra, '全域目標下界', format(r.global_objective_lower, 8));
        if (r.global_gap_upper !== undefined) addDefinition(extra, '目標間隙上界', format(r.global_gap_upper, 8));
        root.append(extra);
      }
    }
    const source = make('p', '各方法的實際設定、幾何輪廓及來源檔案保存在可下載的本例 JSON。耗時來自各次實驗紀錄，不代表相同硬體或等運算成本。');
    root.append(source);
    if (data.provenance) {
      const details = make('details'), summary = make('summary', '查看保存的來源欄位'), pre = make('pre');
      pre.textContent = JSON.stringify(data.provenance, null, 2);
      pre.style.whiteSpace = 'pre-wrap';
      pre.style.fontSize = '10px';
      details.append(summary, pre);
      root.append(details);
    }
  }

  function updateHeading(record) {
    $('case-family').textContent = (FAMILIES[record.family] || record.family) + ' · ' + record.shape_id;
    $('case-title').textContent = record.case;
    $('case-label').textContent = record.label || '';
    $('measurement-summary').replaceChildren(...[
      record.n_views + ' 個方向', 'Δs = ' + record.detector_spacing, record.n_detectors + ' 個 detector',
      angleLabel(record.angle_config), Number(record.eta) === 0 ? '無雜訊' : 'η = ' + record.eta
    ].map(text => make('span', text)));
    const shapeRecords = records.filter(r => r.shape_id === record.shape_id);
    const coverage = $('coverage-note');
    coverage.replaceChildren();
    if (shapeRecords.length > 1) {
      coverage.textContent = '此圖形有 ' + shapeRecords.length + ' 組實測條件，可比較角度、間距與噪音。選單連動，不存在的組合不會插值。';
    } else {
      coverage.append(document.createTextNode('此圖形目前只有基準條件；要比較不同角度數與間距，請選本類的多掃描圖形。'));
      const representative = records.find(r => r.family === record.family && records.filter(other => other.shape_id === r.shape_id).length > 1);
      if (representative) {
        const switchButton = make('button', '切換到 ' + representative.shape_id + ' →');
        switchButton.type = 'button';
        switchButton.addEventListener('click', () => selectRecord(representative));
        coverage.append(switchButton);
      }
    }
    const index = records.indexOf(record);
    $('case-position').textContent = (index + 1) + ' / ' + records.length + ' · 全部案例';
    $('previous-case').disabled = index <= 0;
    $('next-case').disabled = index >= records.length - 1;
  }

  function configureVersion(record, requested) {
    const available = refinements.has(record.case), control = $('result-version');
    selectedVersion = available && requested !== 'original' ? 'refined' : 'original';
    control.replaceChildren(new Option('原版', 'original'));
    if (available) control.append(new Option('追加精修', 'refined'));
    control.value = selectedVersion;
    control.disabled = !available;
    $('version-note').textContent = available
      ? selectedVersion === 'refined' ? '此例已追加精修；使用額外運算，與原版不是等成本比較。' : '顯示原版；可切換至使用額外運算的追加精修。'
      : '此案例目前僅有原版結果。';
  }

  async function selectRecord(record, historyMode = 'push', version) {
    if (!record) return;
    selected = record;
    configureVersion(record, version);
    const versionForRequest = selectedVersion;
    const cacheKey = record.case + ':' + versionForRequest;
    currentData = null;
    const epoch = ++requestEpoch;
    rebuildFilters(record);
    updateHeading(record);
    $('plot-grid').setAttribute('aria-busy', 'true');
    $('download-case').setAttribute('aria-disabled', 'true');
    $('download-case').removeAttribute('href');
    for (const name of ['truth', ...METHODS]) plot(name, null, null, '讀取實驗紀錄中…');
    for (const name of METHODS) {
      $('metrics-' + name).replaceChildren(make('p', '讀取實驗紀錄中…'));
      $('status-' + name).textContent = '—';
      $('status-' + name).classList.remove('is-warning');
    }
    $('provenance').replaceChildren(make('p', '讀取實驗紀錄中…'));
    if (historyMode) {
      const url = new URL(location.href);
      url.searchParams.set('case', record.case);
      url.searchParams.set('version', versionForRequest);
      history[historyMode === 'replace' ? 'replaceState' : 'pushState']({ case: record.case, version: versionForRequest }, '', url);
    }
    announce('正在讀取 ' + record.case + '…');
    try {
      const path = versionForRequest === 'refined' ? 'data/refinements/' + refinements.get(record.case).url : 'data/' + record.url;
      if (!cache.has(cacheKey)) {
        const response = await fetch(path);
        if (!response.ok) throw Error('HTTP ' + response.status);
        const data = await response.json();
        if (data.case !== record.case) throw Error('資料案例與選取案例不一致');
        if (data.measurement?.input_sha256 !== record.input_sha256) throw Error('量測來源雜湊與圖庫不一致');
        for (const method of Object.values(data.methods || {})) {
          if (method.input_sha256 && method.input_sha256 !== record.input_sha256) throw Error('方法使用了不同的量測來源');
        }
        cache.set(cacheKey, data);
      }
      if (epoch !== requestEpoch) return;
      currentData = cache.get(cacheKey);
      renderPlots();
      renderProvenance(record, currentData);
      $('plot-grid').setAttribute('aria-busy', 'false');
      $('download-case').href = path;
      $('download-case').download = record.case + '__' + versionForRequest + '.json';
      $('download-case').setAttribute('aria-disabled', 'false');
      const completed = METHODS.filter(name => currentData.methods?.[name]?.status === 'complete').length;
      announce('已載入 ' + record.case + ' · ' + (versionForRequest === 'refined' ? '追加精修' : '原版') + ' · ' + completed + '/3 種重建完成 · 同一份原始量測');
    } catch (error) {
      if (epoch !== requestEpoch) return;
      $('plot-grid').setAttribute('aria-busy', 'false');
      for (const name of ['truth', ...METHODS]) plot(name, null, null, '資料讀取失敗');
      for (const name of METHODS) $('metrics-' + name).replaceChildren(make('p', '未載入結果。'));
      announce('無法讀取 ' + record.case + '（' + error.message + '）。', true, () => selectRecord(record, false, versionForRequest));
    }
  }

  async function initialize() {
    announce('正在讀取實驗圖庫…');
    try {
      const response = await fetch('data/manifest.json');
      if (!response.ok) throw Error('HTTP ' + response.status);
      manifest = await response.json();
      if (!Array.isArray(manifest.records) || !manifest.records.length) throw Error('圖庫沒有案例');
      records = manifest.records;
      refinements = new Map();
      const refinementResponse = await fetch('data/refinements/manifest.json');
      if (refinementResponse.ok) {
        const refinementManifest = await refinementResponse.json();
        if (!Array.isArray(refinementManifest.records)) throw Error('追加結果清單格式錯誤');
        for (const row of refinementManifest.records) {
          if (!records.some(r => r.case === row.case) || refinements.has(row.case) || !/^cases\/[A-Za-z0-9_-]+\.json$/.test(row.url)) throw Error('追加結果索引與原圖庫不一致');
          refinements.set(row.case, row);
        }
      } else if (refinementResponse.status !== 404) throw Error('追加結果清單 HTTP ' + refinementResponse.status);
      if (new Set(records.map(r => r.case)).size !== records.length) throw Error('圖庫含重複案例 ID');
      const combinations = records.map(r => JSON.stringify(FILTERS.map(filter => key(r, filter))));
      if (new Set(combinations).size !== combinations.length) throw Error('圖庫的參數組合無法唯一對應案例');
      $('case-total').textContent = records.filter(r => r.status === 'complete').length;
      $('family-total').textContent = new Set(records.map(r => r.family)).size + ' 類圖形 · ' + new Set(records.map(r => r.shape_id)).size + ' 個原形';
      const requested = new URL(location.href).searchParams.get('case');
      const record = records.find(r => r.case === requested) || records.find(r => r.case === DEFAULT_CASE) || records[0];
      await selectRecord(record, 'replace', new URL(location.href).searchParams.get('version'));
      if (requested && requested !== record.case) announce('找不到案例「' + requested + '」，已顯示預設案例 ' + record.case + '。', true);
    } catch (error) {
      announce('無法讀取圖庫（' + error.message + '）。請從網站或本機 HTTP 伺服器開啟本頁。', true, initialize);
    }
  }

  $('case-filters').addEventListener('submit', event => event.preventDefault());
  for (const filter of FILTERS) $(filter.id).addEventListener('change', () => selectRecord(rebuildFilters()));
  $('truth-overlay').addEventListener('change', renderPlots);
  $('result-version').addEventListener('change', () => selectRecord(selected, 'push', $('result-version').value));
  $('previous-case').addEventListener('click', () => selectRecord(records[records.indexOf(selected) - 1]));
  $('next-case').addEventListener('click', () => selectRecord(records[records.indexOf(selected) + 1]));
  function openMethodNotes() {
    if (location.hash === '#method-notes') $('method-notes').open = true;
  }
  window.addEventListener('hashchange', openMethodNotes);
  openMethodNotes();
  window.addEventListener('popstate', () => {
    const id = new URL(location.href).searchParams.get('case');
    const record = records.find(r => r.case === id);
    if (record) selectRecord(record, false, new URL(location.href).searchParams.get('version'));
  });
  initialize();
})();
