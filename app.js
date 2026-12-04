(() => {
  "use strict";

  const DATA_DIR = "data";

  const TARGET_CONFIG = {
    ae: {
      label: "After Effects 做法與腳本規格",
      instruction:
        "請參考以下 Motion 片段的視覺風格、節奏與 AE 製作做法，為我的作品規劃完整的 After Effects 分鏡節奏、圖層結構、關鍵影格緩動建議，以及可用原生功能達成的替代方案。"
    },
    three: {
      label: "Three.js / WebGL 互動網頁動畫",
      instruction:
        "請參考以下 Motion 片段的動態語言與 Three.js 做法，為我的作品設計 Three.js 場景架構、關鍵 API 使用方式、Shader／材質重點與時間軸動畫流程。"
    },
    ai: {
      label: "AI 影片生成 Prompt（Kling / Runway / Seedance）",
      instruction:
        "請融合以下 Motion 片段的鏡頭語言、光影質感、色票與英文 Prompt 結構，為我的作品拆解分鏡並產出可直接送進 AI 影片生成模型的英文 Prompt（附中文說明）。"
    },
    hybrid: {
      label: "完整分鏡與跨工具製作規格",
      instruction:
        "請綜合以下 Motion 片段的視覺、節奏與製作方法，幫我產出一份完整的分鏡腳本（含時間軸、鏡頭動態、配色、適合用 AE / Three.js 或 AI 生成的分工建議）。"
    }
  };

  const state = {
    clips: [],
    resources: [],
    categories: [],
    view: "clips", // "clips" | "detail" | "resources"
    openClipId: "",
    clipCategory: "全部",
    clipQuery: "",
    resType: "全部",
    resQuery: "",
    picked: {},
    builderGoal: "30 秒產品介紹影片，16:9，科技感",
    builderTarget: "ae",
    builderOpen: false,
    lastListScrollY: 0
  };

  const el = {};
  let toastTimer = null;

  function cacheDom() {
    el.brandHome = document.getElementById("brand-home");
    el.navClips = document.getElementById("nav-clips");
    el.navResources = document.getElementById("nav-resources");
    el.navClipsCount = document.getElementById("nav-clips-count");
    el.navResourcesCount = document.getElementById("nav-resources-count");
    el.loadingState = document.getElementById("loading-state");
    el.errorState = document.getElementById("error-state");
    el.errorMessage = document.getElementById("error-message");
    el.fallbackFolderInput = document.getElementById("fallback-folder-input");

    el.viewClips = document.getElementById("view-clips");
    el.viewDetail = document.getElementById("view-detail");
    el.viewResources = document.getElementById("view-resources");

    el.clipsSummary = document.getElementById("clips-summary");
    el.clipCategories = document.getElementById("clip-categories");
    el.clipSearch = document.getElementById("clip-search");
    el.clipResultCount = document.getElementById("clip-result-count");
    el.clipClearFilter = document.getElementById("clip-clear-filter");
    el.clipList = document.getElementById("clip-list");
    el.clipEmpty = document.getElementById("clip-empty");
    el.clipEmptyReset = document.getElementById("clip-empty-reset");

    el.promptBuilder = document.getElementById("prompt-builder");
    el.builderToggle = document.getElementById("builder-toggle");
    el.builderBody = document.getElementById("builder-body");
    el.builderCountBadge = document.getElementById("builder-count-badge");
    el.selectedChipsWrap = document.getElementById("selected-chips-wrap");
    el.selectedChips = document.getElementById("selected-chips");
    el.builderClearAll = document.getElementById("builder-clear-all");
    el.builderGoal = document.getElementById("builder-goal");
    el.builderTarget = document.getElementById("builder-target");
    el.builderOutputArea = document.getElementById("builder-output-area");

    el.resourcesSummary = document.getElementById("resources-summary");
    el.resTypes = document.getElementById("res-types");
    el.resSearch = document.getElementById("res-search");
    el.resResultCount = document.getElementById("res-result-count");
    el.resClearFilter = document.getElementById("res-clear-filter");
    el.resourceList = document.getElementById("resource-list");
    el.resEmpty = document.getElementById("res-empty");
    el.resEmptyReset = document.getElementById("res-empty-reset");

    el.floatingBar = document.getElementById("floating-builder-bar");
    el.floatingBarText = document.getElementById("floating-bar-text");
    el.floatingBarJump = document.getElementById("floating-bar-jump");
    el.toast = document.getElementById("toast");
    el.footerStats = document.getElementById("footer-stats");
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeUrl(raw) {
    if (!raw || typeof raw !== "string") return "";
    let cleaned = raw.trim();
    // 修正少數 X 連結在帳號後夾帶全形括號備註的情況，例如 https://x.com/handle（名稱）/status/123
    cleaned = cleaned.replace(
      /^(https?:\/\/(?:x\.com|twitter\.com)\/[^/\s（(]+)[（(][^/]*[）)](\/status\/\d+.*)$/i,
      "$1$2"
    );
    if (!/^https?:\/\//i.test(cleaned)) return "";
    return cleaned;
  }

  function formatDuration(sec) {
    if (typeof sec !== "number" || !Number.isFinite(sec) || sec <= 0) return "";
    const rounded = Math.round(sec);
    const m = Math.floor(rounded / 60);
    const s = rounded % 60;
    if (m === 0) return `${rounded}s`;
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function formatTimestamp(sec) {
    if (typeof sec !== "number" || !Number.isFinite(sec)) return "";
    if (sec < 60) {
      return Number.isInteger(sec) ? `${sec}s` : `${sec.toFixed(1)}s`;
    }
    const m = Math.floor(sec / 60);
    const rem = Math.round(sec % 60);
    return `${m}:${String(rem).padStart(2, "0")}`;
  }

  function getClipThumb(clip) {
    const file = clip.image || clip.gif || "";
    return file ? `${DATA_DIR}/${encodeURIComponent(file)}` : "";
  }

  function isClipGif(clip) {
    const file = clip.image || clip.gif || "";
    return clip.media === "gif" || /\.gif$/i.test(file);
  }

  function getDateRange(items, field) {
    const dates = items
      .map((item) => item[field])
      .filter((d) => typeof d === "string" && d.length >= 10)
      .sort();
    if (!dates.length) return "";
    return dates[0] === dates[dates.length - 1]
      ? dates[0]
      : `${dates[0]} 至 ${dates[dates.length - 1]}`;
  }

  function showToast(message) {
    el.toast.textContent = message;
    el.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2000);
  }

  async function copyText(text, triggerBtn) {
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (_) {
      copied = false;
    }
    if (!copied) {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try {
        copied = document.execCommand("copy");
      } catch (_) {
        copied = false;
      }
      document.body.removeChild(ta);
    }
    if (copied) {
      if (triggerBtn) {
        const prev = triggerBtn.textContent;
        triggerBtn.textContent = "已複製";
        triggerBtn.classList.add("is-copied");
        setTimeout(() => {
          triggerBtn.textContent = prev;
          triggerBtn.classList.remove("is-copied");
        }, 1500);
      }
      showToast("已複製到剪貼簿");
    } else {
      showToast("複製失敗，請手動選取文字複製");
    }
  }

  function sortClipsNewestFirst(clips) {
    return [...clips].sort((a, b) => {
      const da = a.analyzedDate || "";
      const db = b.analyzedDate || "";
      if (da !== db) return db.localeCompare(da);
      return String(b.id || "").localeCompare(String(a.id || ""));
    });
  }

  function sortResourcesNewestFirst(resources) {
    return [...resources].sort((a, b) => {
      const da = a.added || "";
      const db = b.added || "";
      if (da !== db) return db.localeCompare(da);
      const pa = a.postedAt || "";
      const pb = b.postedAt || "";
      if (pa !== pb) return pb.localeCompare(pa);
      return 0;
    });
  }

  function buildClipCategories() {
    const countMap = {};
    state.clips.forEach((c) => {
      const name = c.categoryName || c.category || "未分類";
      countMap[name] = (countMap[name] || 0) + 1;
    });

    const ordered = [];
    const seen = new Set();

    if (Array.isArray(state.categories)) {
      state.categories.forEach((cat) => {
        const name = cat.name;
        if (name && countMap[name]) {
          ordered.push({ value: name, label: name, count: countMap[name] });
          seen.add(name);
        }
      });
    }

    Object.keys(countMap).forEach((name) => {
      if (!seen.has(name)) {
        ordered.push({ value: name, label: name, count: countMap[name] });
      }
    });

    return [{ value: "全部", label: "全部", count: state.clips.length }, ...ordered];
  }

  function buildResourceTypes() {
    const countMap = {};
    state.resources.forEach((r) => {
      const t = r.type || "其他";
      countMap[t] = (countMap[t] || 0) + 1;
    });
    const order = ["工具/腳本", "插件", "教學/技巧", "新聞/發布", "作品分享"];
    const keys = Object.keys(countMap).sort((a, b) => {
      const ia = order.indexOf(a);
      const ib = order.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return countMap[b] - countMap[a];
    });
    return [
      { value: "全部", label: "全部", count: state.resources.length },
      ...keys.map((k) => ({ value: k, label: k, count: countMap[k] }))
    ];
  }

  function getFilteredClips() {
    const terms = state.clipQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return state.clips.filter((c) => {
      const catName = c.categoryName || c.category || "未分類";
      if (state.clipCategory !== "全部" && catName !== state.clipCategory) {
        return false;
      }
      if (!terms.length) return true;
      const haystack = [
        c.title,
        c.summary,
        c.summary_short,
        catName,
        c.author,
        c.site,
        c.bestFor,
        c.videoPromptEn,
        c.videoPromptZh,
        ...(Array.isArray(c.style) ? c.style : []),
        ...(Array.isArray(c.subcategories) ? c.subcategories : []),
        ...(Array.isArray(c.tags) ? c.tags : [])
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return terms.every((t) => haystack.includes(t));
    });
  }

  function getFilteredResources() {
    const terms = state.resQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return state.resources.filter((r) => {
      const t = r.type || "其他";
      if (state.resType !== "全部" && t !== state.resType) {
        return false;
      }
      if (!terms.length) return true;
      const haystack = [
        r.title,
        r.summary,
        t,
        r.categoryName,
        r.price,
        r.author,
        ...(Array.isArray(r.software) ? r.software : []),
        ...(Array.isArray(r.caveats) ? r.caveats : []),
        ...(Array.isArray(r.details) ? r.details : [])
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return terms.every((term) => haystack.includes(term));
    });
  }

  function getChosenClips() {
    return state.clips.filter((c) => !!state.picked[c.id]);
  }

  function buildClaudePrompt(chosen, goal, targetKey) {
    const cfg = TARGET_CONFIG[targetKey] || TARGET_CONFIG.ae;
    const lines = [
      `我想做的作品：${goal.trim() || "（請補充作品目標）"}`,
      `輸出目標：${cfg.label}`,
      "",
      cfg.instruction,
      "",
      `以下是我挑選的 ${chosen.length} 支參考片段：`,
      ""
    ];

    chosen.forEach((c, idx) => {
      const subtags = Array.isArray(c.subcategories) && c.subcategories.length
        ? c.subcategories.join("、")
        : "無";
      const styles = Array.isArray(c.style) && c.style.length
        ? c.style.join("、")
        : "無";
      const colors = Array.isArray(c.palette) && c.palette.length
        ? c.palette.map((p) => (typeof p === "string" ? p : p.hex)).filter(Boolean).join(", ")
        : "無";

      lines.push(`### 參考 ${idx + 1}：${c.title}`);
      lines.push(`- 分類：${c.categoryName || c.category}（${subtags}）`);
      lines.push(`- 一句話重點：${c.summary_short || c.summary || ""}`);
      lines.push(`- 風格與色票：${styles} ｜ 色票：${colors}`);
      if (targetKey === "ae" && c.ae && c.ae.approach) {
        lines.push(`- AE 做法參考：${c.ae.approach}`);
      } else if (targetKey === "three" && c.three && c.three.approach) {
        lines.push(`- Three.js 做法參考：${c.three.approach}`);
      } else if (targetKey === "hybrid") {
        if (c.ae && c.ae.approach) lines.push(`- AE 做法參考：${c.ae.approach}`);
        if (c.three && c.three.approach) lines.push(`- Three.js 做法參考：${c.three.approach}`);
      }
      if (c.videoPromptEn) {
        lines.push(`- AI 影片 Prompt：${c.videoPromptEn}`);
      }
      if (c.url) {
        lines.push(`- 原作連結：${c.segmentUrl || c.url}`);
      }
      lines.push("");
    });

    lines.push("請融合以上參考的優點，避免照抄單一作品，並給我清楚可執行的下一步。");
    return lines.join("\n");
  }

  function renderTopNav() {
    const isRes = state.view === "resources";
    el.navClips.classList.toggle("is-active", !isRes);
    el.navResources.classList.toggle("is-active", isRes);
    el.navClipsCount.textContent = String(state.clips.length);
    el.navResourcesCount.textContent = String(state.resources.length);
  }

  function renderClipCategories() {
    const cats = buildClipCategories();
    el.clipCategories.innerHTML = cats
      .map(
        (cat) => `
          <button
            type="button"
            class="seg-btn ${state.clipCategory === cat.value ? "is-active" : ""}"
            role="tab"
            aria-selected="${state.clipCategory === cat.value ? "true" : "false"}"
            data-clip-cat="${escapeHtml(cat.value)}"
          >
            <span>${escapeHtml(cat.label)}</span>
            <span class="seg-count">${cat.count}</span>
          </button>
        `
      )
      .join("");
  }

  function renderClipList() {
    const shown = getFilteredClips();
    const isFiltered = state.clipCategory !== "全部" || state.clipQuery.trim() !== "";
    el.clipResultCount.textContent = `顯示 ${shown.length} / ${state.clips.length} 支作品`;
    el.clipClearFilter.hidden = !isFiltered;

    if (!shown.length) {
      el.clipList.innerHTML = "";
      el.clipEmpty.hidden = false;
      return;
    }

    el.clipEmpty.hidden = true;
    el.clipList.innerHTML = shown
      .map((c) => {
        const thumb = getClipThumb(c);
        const gifFlag = isClipGif(c);
        const dur = formatDuration(c.durationSec);
        const subtags = Array.isArray(c.subcategories) ? c.subcategories.join("、") : "";
        const picked = !!state.picked[c.id];
        return `
          <article class="clip-card ${picked ? "is-picked" : ""}" data-clip-card="${escapeHtml(c.id)}">
            <div class="clip-card-header">
              <h2 class="clip-card-title" data-open-clip="${escapeHtml(c.id)}">${escapeHtml(c.title)}</h2>
              <span class="clip-card-date">${escapeHtml(c.analyzedDate || "")}</span>
            </div>
            <div class="clip-card-grid">
              <div class="media-frame ${gifFlag ? "is-gif" : ""}" data-open-clip="${escapeHtml(c.id)}" title="點擊查看完整分析">
                ${
                  thumb
                    ? `<img src="${thumb}" alt="${escapeHtml(c.title)} 預覽縮圖" loading="lazy">`
                    : ""
                }
                <div class="media-badges">
                  ${gifFlag ? '<span class="media-badge">GIF 動態</span>' : ""}
                  ${dur ? `<span class="media-badge">${escapeHtml(dur)}</span>` : ""}
                  ${c.site ? `<span class="media-badge">${escapeHtml(c.site)}</span>` : ""}
                </div>
              </div>
              <div class="clip-card-body">
                <div class="clip-tags-row">
                  <span class="pill pill-accent">${escapeHtml(c.categoryName || c.category || "未分類")}</span>
                  ${subtags ? `<span class="subtags-text">${escapeHtml(subtags)}</span>` : ""}
                </div>
                <p class="clip-short">${escapeHtml(c.summary_short || c.summary || "")}</p>
                ${
                  c.videoPromptEn
                    ? `
                  <div class="code-box max-h-160">
                    <div class="code-box-bar">
                      <span class="code-box-label">AI 影片 Prompt（EN）</span>
                      <button type="button" class="copy-btn" data-copy-prompt="${escapeHtml(c.id)}">複製 Prompt</button>
                    </div>
                    <pre>${escapeHtml(c.videoPromptEn)}</pre>
                  </div>
                `
                    : ""
                }
                <div class="clip-actions">
                  <button type="button" class="btn btn-primary" data-open-clip="${escapeHtml(c.id)}">查看完整分析</button>
                  <label class="toggle-label">
                    <input type="checkbox" class="toggle-input" data-pick-clip="${escapeHtml(c.id)}" ${picked ? "checked" : ""}>
                    <span>加入組合指令</span>
                  </label>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderPromptBuilder() {
    const chosen = getChosenClips();
    el.builderCountBadge.textContent = `已選 ${chosen.length} 支`;
    el.builderToggle.setAttribute("aria-expanded", state.builderOpen ? "true" : "false");
    el.builderBody.hidden = !state.builderOpen;
    el.builderToggle.querySelector(".collapsible-hint").textContent = state.builderOpen
      ? "點擊收合"
      : "展開產生可複製指令";

    if (chosen.length > 0) {
      el.selectedChipsWrap.hidden = false;
      el.selectedChips.innerHTML = chosen
        .map(
          (c) => `
            <span class="selected-chip">
              <span>${escapeHtml(c.title)}</span>
              <button type="button" class="chip-remove" data-unpick-clip="${escapeHtml(c.id)}" aria-label="移除 ${escapeHtml(c.title)}">×</button>
            </span>
          `
        )
        .join("");
      const built = buildClaudePrompt(chosen, state.builderGoal, state.builderTarget);
      el.builderOutputArea.innerHTML = `
        <div class="code-box max-h-420">
          <div class="code-box-bar">
            <span class="code-box-label">組好的 Claude 指令（含 ${chosen.length} 支片段）</span>
            <button type="button" class="copy-btn" id="copy-built-prompt">複製整段指令</button>
          </div>
          <pre id="built-prompt-text">${escapeHtml(built)}</pre>
        </div>
      `;
    } else {
      el.selectedChipsWrap.hidden = true;
      el.selectedChips.innerHTML = "";
      el.builderOutputArea.innerHTML = `<div class="callout">還沒選片段。請先在上方片庫卡片開啟「加入組合指令」。</div>`;
    }

    // 浮動快捷列：只在片庫列表頁且有已選片段時顯示
    if (state.view === "clips" && chosen.length > 0) {
      el.floatingBar.hidden = false;
      el.floatingBarText.textContent = `已選 ${chosen.length} 支片段`;
    } else {
      el.floatingBar.hidden = true;
    }
  }

  function renderClipDetail() {
    const clip = state.clips.find((c) => c.id === state.openClipId);
    if (!clip) {
      navigateTo("clips", "", true);
      return;
    }

    const thumb = getClipThumb(clip);
    const gifFlag = isClipGif(clip);
    const dur = formatDuration(clip.durationSec);
    const picked = !!state.picked[clip.id];
    const diff = clip.difficulty || {};
    const subtags = Array.isArray(clip.subcategories) ? clip.subcategories.join("、") : "—";
    const styles = Array.isArray(clip.style) ? clip.style.join("、") : "—";
    const sourceText = [
      clip.author || "未知作者",
      clip.license || "未標註授權",
      clip.analyzedDate ? `分析於 ${clip.analyzedDate}` : ""
    ]
      .filter(Boolean)
      .join(" · ");

    const paletteHtml =
      Array.isArray(clip.palette) && clip.palette.length
        ? `<div class="palette-list">${clip.palette
            .map((p) => {
              const hex = typeof p === "string" ? p : p.hex || "";
              const role = typeof p === "object" && p && p.role ? p.role : "";
              if (!hex) return "";
              return `
                <button type="button" class="swatch-btn" data-copy-hex="${escapeHtml(hex)}" title="點擊複製色碼 ${escapeHtml(hex)}">
                  <span class="swatch-chip" style="background:${escapeHtml(hex)}"></span>
                  <span>${escapeHtml(hex)}</span>
                  ${role ? `<span class="swatch-role">${escapeHtml(role)}</span>` : ""}
                </button>
              `;
            })
            .join("")}</div>`
        : "—";

    // 節奏與緩動
    const rhythmItems = [];
    if (Array.isArray(clip.beats)) {
      clip.beats.forEach((b) => {
        if (typeof b === "string") {
          rhythmItems.push(`<li>${escapeHtml(b)}</li>`);
        } else if (b && (b.event || b.t != null)) {
          const ts = b.t != null ? `<span class="beat-tag">${escapeHtml(formatTimestamp(b.t))}</span>` : "";
          rhythmItems.push(`<li>${ts}${escapeHtml(b.event || "")}</li>`);
        }
      });
    }
    if (Array.isArray(clip.easing)) {
      clip.easing.forEach((e) => {
        if (typeof e === "string") {
          rhythmItems.push(`<li>${escapeHtml(e)}</li>`);
        } else if (e) {
          const seg = e.segment ? `<span class="beat-tag">${escapeHtml(e.segment)}</span>` : "";
          const curve = e.curve ? `<span class="easing-tag">${escapeHtml(e.curve)}</span>` : "";
          const ev = e.evidence ? escapeHtml(e.evidence) : "";
          rhythmItems.push(`<li>${seg}${curve}${ev}</li>`);
        }
      });
    }

    // 製作做法（AE / Three.js）
    const renderAe = () => {
      if (!clip.ae) return "—";
      if (typeof clip.ae === "string") return escapeHtml(clip.ae);
      const parts = [];
      if (clip.ae.approach) parts.push(`<div>${escapeHtml(clip.ae.approach)}</div>`);
      if (Array.isArray(clip.ae.plugins) && clip.ae.plugins.length) {
        parts.push(`<div class="method-sub"><strong>常用插件：</strong>${escapeHtml(clip.ae.plugins.join("、"))}</div>`);
      }
      if (clip.ae.nativeAlternative) {
        parts.push(`<div class="method-sub"><strong>原生替代：</strong>${escapeHtml(clip.ae.nativeAlternative)}</div>`);
      }
      return parts.join("") || "—";
    };

    const renderThree = () => {
      if (!clip.three) return "—";
      if (typeof clip.three === "string") return escapeHtml(clip.three);
      const parts = [];
      if (clip.three.approach) parts.push(`<div>${escapeHtml(clip.three.approach)}</div>`);
      if (Array.isArray(clip.three.keyApis) && clip.three.keyApis.length) {
        parts.push(`<div class="method-sub"><strong>關鍵 API：</strong>${escapeHtml(clip.three.keyApis.join("、"))}</div>`);
      }
      return parts.join("") || "—";
    };

    // 原作與代表片段連結
    const originalUrl = sanitizeUrl(clip.url);
    const segmentUrl = sanitizeUrl(clip.segmentUrl);
    const segmentSite = clip.site === "Behance" ? "YouTube" : (clip.site || "原平台");
    const segRange =
      clip.segment && clip.segment.start != null && clip.segment.end != null
        ? `${formatTimestamp(clip.segment.start)} – ${formatTimestamp(clip.segment.end)}`
        : "";

    const linkCardsHtml = [
      originalUrl
        ? `
        <a class="link-card" href="${escapeHtml(originalUrl)}" target="_blank" rel="noopener noreferrer">
          <div>
            <div class="link-card-title">${escapeHtml(clip.title)}</div>
            <div class="link-card-site">原作 · ${escapeHtml(clip.site || "外部連結")}</div>
          </div>
          <span class="link-card-arrow" aria-hidden="true">↗</span>
        </a>
      `
        : "",
      segmentUrl
        ? `
        <a class="link-card" href="${escapeHtml(segmentUrl)}" target="_blank" rel="noopener noreferrer">
          <div>
            <div class="link-card-title">代表片段（時間點${segRange ? `：${escapeHtml(segRange)}` : ""}）</div>
            <div class="link-card-site">${escapeHtml(segmentSite)}</div>
          </div>
          <span class="link-card-arrow" aria-hidden="true">↗</span>
        </a>
      `
        : ""
    ]
      .filter(Boolean)
      .join("");

    const useCaseRows = Array.isArray(clip.useCases) && clip.useCases.length
      ? clip.useCases
          .map(
            (u) => `
          <tr>
            <td><strong>${escapeHtml(u.scenario || "")}</strong></td>
            <td class="col-fit">${u.fit != null ? `${escapeHtml(u.fit)}/5` : "—"}</td>
            <td>${escapeHtml(u.why || "")}</td>
            <td>${escapeHtml(u.adaptation || "")}</td>
          </tr>
        `
          )
          .join("")
      : `<tr><td colspan="4">尚無適合用途紀錄。</td></tr>`;

    el.viewDetail.innerHTML = `
      <div class="detail-topbar">
        <button type="button" class="btn btn-secondary" id="detail-back-btn">← 回列表</button>
        <label class="toggle-label">
          <input type="checkbox" class="toggle-input" data-pick-clip="${escapeHtml(clip.id)}" ${picked ? "checked" : ""}>
          <span>加入組合指令</span>
        </label>
      </div>

      <header class="detail-hero">
        <h1>${escapeHtml(clip.title)}</h1>
        <p class="detail-summary">${escapeHtml(clip.summary || clip.summary_short || "")}</p>
      </header>

      <section class="section-card">
        <h2 class="section-heading">原作</h2>
        <div class="link-cards">${linkCardsHtml}</div>
        ${
          clip.segment && clip.segment.reason
            ? `<p class="segment-note"><strong>代表片段${segRange ? `（${escapeHtml(segRange)}）` : ""}：</strong>${escapeHtml(clip.segment.reason)}</p>`
            : ""
        }
      </section>

      <section class="section-card">
        <h2 class="section-heading">影片與重點</h2>
        <div class="detail-two-col">
          <div class="detail-media-box">
            ${thumb ? `<img src="${thumb}" alt="${escapeHtml(clip.title)} 預覽縮圖">` : ""}
            <div class="detail-media-caption">
              <span>${gifFlag ? "GIF 動態預覽" : "作品預覽圖"}</span>
              <span>${[clip.site, dur].filter(Boolean).map(escapeHtml).join(" · ")}</span>
            </div>
          </div>
          <dl class="props-list">
            <div class="prop-row">
              <dt class="prop-label">分類</dt>
              <dd class="prop-value"><span class="pill pill-accent">${escapeHtml(clip.categoryName || clip.category || "未分類")}</span></dd>
            </div>
            <div class="prop-row">
              <dt class="prop-label">子分類</dt>
              <dd class="prop-value">${escapeHtml(subtags)}</dd>
            </div>
            <div class="prop-row">
              <dt class="prop-label">最適合</dt>
              <dd class="prop-value">${escapeHtml(clip.bestFor || "—")}</dd>
            </div>
            <div class="prop-row">
              <dt class="prop-label">不適合</dt>
              <dd class="prop-value">${escapeHtml(clip.avoid || "—")}</dd>
            </div>
            <div class="prop-row">
              <dt class="prop-label">風格</dt>
              <dd class="prop-value">${escapeHtml(styles)}</dd>
            </div>
            <div class="prop-row">
              <dt class="prop-label">難度</dt>
              <dd class="prop-value">
                AE ${diff.ae != null ? escapeHtml(diff.ae) : "—"}/5 ·
                Three.js ${diff.three != null ? escapeHtml(diff.three) : "—"}/5 ·
                AI 影片 ${diff.ai != null ? escapeHtml(diff.ai) : "—"}/5
              </dd>
            </div>
            <div class="prop-row">
              <dt class="prop-label">來源</dt>
              <dd class="prop-value">${escapeHtml(sourceText)}</dd>
            </div>
            <div class="prop-row">
              <dt class="prop-label">色票</dt>
              <dd class="prop-value">${paletteHtml}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section class="section-card">
        <h2 class="section-heading">AI 影片 prompt</h2>
        <div class="prompt-stack">
          <div class="code-box">
            <div class="code-box-bar">
              <span class="code-box-label">English Prompt</span>
              <button type="button" class="copy-btn" data-copy-prompt="${escapeHtml(clip.id)}">複製英文 Prompt</button>
            </div>
            <pre>${escapeHtml(clip.videoPromptEn || "無")}</pre>
          </div>
          ${
            clip.videoPromptZh
              ? `
            <div class="prompt-zh-box">
              <div class="prompt-zh-label">中文對照</div>
              <div>${escapeHtml(clip.videoPromptZh)}</div>
            </div>
          `
              : ""
          }
        </div>
      </section>

      <section class="section-card">
        <h2 class="section-heading">適合用途</h2>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>用途</th>
                <th class="col-fit">契合度</th>
                <th>為什麼</th>
                <th>要怎麼改</th>
              </tr>
            </thead>
            <tbody>${useCaseRows}</tbody>
          </table>
        </div>
      </section>

      <div class="detail-two-col">
        <section class="section-card">
          <h2 class="section-heading">節奏與緩動</h2>
          ${
            rhythmItems.length
              ? `<ol class="numbered-list">${rhythmItems.join("")}</ol>`
              : `<p class="muted-small">此筆作品尚未記錄節奏與緩動細節。</p>`
          }
        </section>

        <section class="section-card">
          <h2 class="section-heading">製作做法</h2>
          <dl class="props-list">
            <div class="prop-row prop-wide">
              <dt class="prop-label">After Effects</dt>
              <dd class="prop-value">${renderAe()}</dd>
            </div>
            <div class="prop-row prop-wide">
              <dt class="prop-label">Three.js</dt>
              <dd class="prop-value">${renderThree()}</dd>
            </div>
          </dl>
        </section>
      </div>

    `;
  }

  function getPricePillClass(price) {
    const p = String(price || "");
    if (p.includes("免費") && !p.includes("付費")) return "pill-free";
    if (p.includes("付費") || p.includes("$") || p.includes("買斷") || p.includes("訂閱")) return "pill-paid";
    return "pill-neutral";
  }

  function getPostButtonLabel(url) {
    if (/x\.com|twitter\.com/i.test(url)) return "查看 X 貼文 ↗";
    if (/youtube\.com|youtu\.be/i.test(url)) return "查看 YouTube 原片 ↗";
    return "開啟原始頁面 ↗";
  }

  function getShortHost(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch (_) {
      return "外部連結";
    }
  }

  function renderResourceTypes() {
    const types = buildResourceTypes();
    el.resTypes.innerHTML = types
      .map(
        (t) => `
          <button
            type="button"
            class="seg-btn ${state.resType === t.value ? "is-active" : ""}"
            role="tab"
            aria-selected="${state.resType === t.value ? "true" : "false"}"
            data-res-type="${escapeHtml(t.value)}"
          >
            <span>${escapeHtml(t.label)}</span>
            <span class="seg-count">${t.count}</span>
          </button>
        `
      )
      .join("");
  }

  function renderResourceList() {
    const shown = getFilteredResources();
    const isFiltered = state.resType !== "全部" || state.resQuery.trim() !== "";
    el.resResultCount.textContent = `顯示 ${shown.length} / ${state.resources.length} 筆資料`;
    el.resClearFilter.hidden = !isFiltered;

    if (!shown.length) {
      el.resourceList.innerHTML = "";
      el.resEmpty.hidden = false;
      return;
    }

    el.resEmpty.hidden = true;
    el.resourceList.innerHTML = shown
      .map((r) => {
        const hasImg = !!r.image;
        const imgSrc = hasImg ? `${DATA_DIR}/${encodeURIComponent(r.image)}` : "";
        const postHref = sanitizeUrl(r.postUrl);
        const softwareTags = Array.isArray(r.software)
          ? r.software.map((s) => `<span class="pill">${escapeHtml(s)}</span>`).join("")
          : "";
        const caveats = Array.isArray(r.caveats) ? r.caveats.filter(Boolean) : [];
        const details = Array.isArray(r.details) ? r.details.filter(Boolean) : [];
        const extraLinks = Array.isArray(r.links)
          ? r.links
              .map((l) => sanitizeUrl(l))
              .filter((l) => l && l !== postHref)
          : [];
        const authorParts = [];
        if (r.author) authorParts.push(r.author);
        if (Array.isArray(r.credit) && r.credit.length) {
          authorParts.push(`來源：${r.credit.join("、")}`);
        }

        return `
          <article class="resource-card">
            <div class="resource-grid ${hasImg ? "" : "no-image"}">
              ${
                hasImg
                  ? `
                <div class="resource-thumb">
                  <img src="${imgSrc}" alt="${escapeHtml(r.title)} 預覽縮圖" loading="lazy">
                </div>
              `
                  : ""
              }
              <div class="resource-body">
                <div class="resource-meta-row">
                  <span class="pill pill-accent">${escapeHtml(r.type || "工具/新知")}</span>
                  ${r.price ? `<span class="pill ${getPricePillClass(r.price)}">價格：${escapeHtml(r.price)}</span>` : ""}
                  ${r.categoryName ? `<span class="pill">${escapeHtml(r.categoryName)}</span>` : ""}
                  ${softwareTags}
                  <span class="resource-date">加入於 ${escapeHtml(r.added || "")}</span>
                </div>
                <h2 class="resource-title">${escapeHtml(r.title)}</h2>
                <p class="resource-summary">${escapeHtml(r.summary || "")}</p>
                ${
                  caveats.length
                    ? `
                  <div class="caveat-box">
                    <div class="caveat-title">注意事項</div>
                    <ul>${caveats.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>
                  </div>
                `
                    : ""
                }
                ${
                  details.length
                    ? `
                  <details class="res-details">
                    <summary>詳細補充（${details.length} 條）</summary>
                    <ul>${details.map((d) => `<li>${escapeHtml(d)}</li>`).join("")}</ul>
                  </details>
                `
                    : ""
                }
                <div class="resource-links-row">
                  ${
                    postHref
                      ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(postHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(getPostButtonLabel(postHref))}</a>`
                      : ""
                  }
                  ${extraLinks
                    .map(
                      (href) =>
                        `<a class="btn btn-secondary btn-sm" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(getShortHost(href))} ↗</a>`
                    )
                    .join("")}
                  ${authorParts.length ? `<span class="resource-author">${escapeHtml(authorParts.join(" · "))}</span>` : ""}
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderViewVisibility() {
    el.loadingState.hidden = true;
    el.errorState.hidden = true;
    el.viewClips.hidden = state.view !== "clips";
    el.viewDetail.hidden = state.view !== "detail";
    el.viewResources.hidden = state.view !== "resources";
    renderTopNav();
    renderPromptBuilder();
  }

  function renderAll() {
    const clipRange = getDateRange(state.clips, "analyzedDate");
    const resRange = getDateRange(state.resources, "added");
    el.clipsSummary.textContent = `每天自動收集並分析的 motion graphic 視覺庫，目前共 ${state.clips.length} 支作品（${clipRange}），依最新分析排在前面。點「查看完整分析」看細節與製作做法，或直接複製 AI 影片 prompt。`;
    el.resourcesSummary.textContent = `整理自 X 與網路的動態設計工具、腳本、插件、教學與產業新知，目前共 ${state.resources.length} 筆（${resRange}），依加入日期由新到舊排列。`;
    el.footerStats.textContent = `片庫 ${state.clips.length} 支 · 工具與新知 ${state.resources.length} 筆`;

    renderClipCategories();
    renderClipList();
    renderResourceTypes();
    renderResourceList();
    if (state.view === "detail") {
      renderClipDetail();
    }
    renderViewVisibility();
  }

  function navigateTo(view, clipId, replaceHash) {
    if (view === "detail" && state.view === "clips") {
      state.lastListScrollY = window.scrollY || 0;
    }

    const prevView = state.view;
    state.view = view;
    state.openClipId = view === "detail" ? clipId : "";

    let newHash = "#clips";
    if (view === "detail" && clipId) newHash = `#clip/${encodeURIComponent(clipId)}`;
    else if (view === "resources") newHash = "#resources";

    if (window.location.hash !== newHash) {
      if (replaceHash && history.replaceState) {
        history.replaceState(null, "", newHash);
      } else {
        window.location.hash = newHash;
      }
    }

    if (view === "detail") {
      renderClipDetail();
      renderViewVisibility();
      window.scrollTo({ top: 0, behavior: "instant" });
    } else if (view === "clips") {
      renderClipList();
      renderViewVisibility();
      if (prevView === "detail") {
        window.scrollTo({ top: state.lastListScrollY, behavior: "instant" });
      } else {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    } else {
      renderViewVisibility();
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  function applyHashRoute() {
    const hash = (window.location.hash || "").replace(/^#/, "");
    if (hash.startsWith("clip/")) {
      const id = decodeURIComponent(hash.slice(5));
      if (state.clips.some((c) => c.id === id)) {
        state.view = "detail";
        state.openClipId = id;
        renderClipDetail();
        renderViewVisibility();
        window.scrollTo({ top: 0, behavior: "instant" });
        return;
      }
    }
    if (hash === "resources") {
      state.view = "resources";
      state.openClipId = "";
      renderViewVisibility();
      return;
    }
    state.view = "clips";
    state.openClipId = "";
    renderClipList();
    renderViewVisibility();
  }

  function setClipPicked(clipId, value) {
    if (value) state.picked[clipId] = true;
    else delete state.picked[clipId];

    // 同步列表卡片樣式與開關
    const card = el.clipList.querySelector(`[data-clip-card="${CSS.escape(clipId)}"]`);
    if (card) {
      card.classList.toggle("is-picked", !!value);
      const input = card.querySelector(`[data-pick-clip="${CSS.escape(clipId)}"]`);
      if (input) input.checked = !!value;
    }
    renderPromptBuilder();
  }

  function bindEvents() {
    el.brandHome.addEventListener("click", () => navigateTo("clips"));
    el.brandHome.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        navigateTo("clips");
      }
    });

    el.navClips.addEventListener("click", () => navigateTo("clips"));
    el.navResources.addEventListener("click", () => navigateTo("resources"));

    // 片庫分類切換
    el.clipCategories.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-clip-cat]");
      if (!btn) return;
      state.clipCategory = btn.getAttribute("data-clip-cat") || "全部";
      renderClipCategories();
      renderClipList();
    });

    // 片庫搜尋
    el.clipSearch.addEventListener("input", () => {
      state.clipQuery = el.clipSearch.value;
      renderClipList();
    });

    const resetClipFilters = () => {
      state.clipCategory = "全部";
      state.clipQuery = "";
      el.clipSearch.value = "";
      renderClipCategories();
      renderClipList();
    };
    el.clipClearFilter.addEventListener("click", resetClipFilters);
    el.clipEmptyReset.addEventListener("click", resetClipFilters);

    // 片庫卡片操作（事件委派）
    el.clipList.addEventListener("click", (e) => {
      const copyBtn = e.target.closest("[data-copy-prompt]");
      if (copyBtn) {
        const id = copyBtn.getAttribute("data-copy-prompt");
        const clip = state.clips.find((c) => c.id === id);
        if (clip && clip.videoPromptEn) copyText(clip.videoPromptEn, copyBtn);
        return;
      }
      const openTarget = e.target.closest("[data-open-clip]");
      if (openTarget) {
        const id = openTarget.getAttribute("data-open-clip");
        if (id) navigateTo("detail", id);
      }
    });

    el.clipList.addEventListener("change", (e) => {
      const pickInput = e.target.closest("[data-pick-clip]");
      if (!pickInput) return;
      const id = pickInput.getAttribute("data-pick-clip");
      if (id) setClipPicked(id, pickInput.checked);
    });

    // 完整分析頁事件
    el.viewDetail.addEventListener("click", (e) => {
      if (e.target.closest("#detail-back-btn")) {
        navigateTo("clips");
        return;
      }
      const copyBtn = e.target.closest("[data-copy-prompt]");
      if (copyBtn) {
        const id = copyBtn.getAttribute("data-copy-prompt");
        const clip = state.clips.find((c) => c.id === id);
        if (clip && clip.videoPromptEn) copyText(clip.videoPromptEn, copyBtn);
        return;
      }
      const swatchBtn = e.target.closest("[data-copy-hex]");
      if (swatchBtn) {
        const hex = swatchBtn.getAttribute("data-copy-hex");
        if (hex) copyText(hex);
      }
    });

    el.viewDetail.addEventListener("change", (e) => {
      const pickInput = e.target.closest("[data-pick-clip]");
      if (!pickInput) return;
      const id = pickInput.getAttribute("data-pick-clip");
      if (id) setClipPicked(id, pickInput.checked);
    });

    // 組合指令區塊
    el.builderToggle.addEventListener("click", () => {
      state.builderOpen = !state.builderOpen;
      renderPromptBuilder();
    });

    el.builderGoal.addEventListener("input", () => {
      state.builderGoal = el.builderGoal.value;
      renderPromptBuilder();
    });

    el.builderTarget.addEventListener("change", () => {
      state.builderTarget = el.builderTarget.value;
      renderPromptBuilder();
    });

    el.selectedChips.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-unpick-clip]");
      if (!btn) return;
      const id = btn.getAttribute("data-unpick-clip");
      if (id) setClipPicked(id, false);
    });

    el.builderClearAll.addEventListener("click", () => {
      Object.keys(state.picked).forEach((id) => setClipPicked(id, false));
    });

    el.builderOutputArea.addEventListener("click", (e) => {
      const copyBtn = e.target.closest("#copy-built-prompt");
      if (!copyBtn) return;
      const pre = document.getElementById("built-prompt-text");
      if (pre) copyText(pre.textContent || "", copyBtn);
    });

    el.floatingBarJump.addEventListener("click", () => {
      state.builderOpen = true;
      renderPromptBuilder();
      el.promptBuilder.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    // 工具與新知篩選
    el.resTypes.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-res-type]");
      if (!btn) return;
      state.resType = btn.getAttribute("data-res-type") || "全部";
      renderResourceTypes();
      renderResourceList();
    });

    el.resSearch.addEventListener("input", () => {
      state.resQuery = el.resSearch.value;
      renderResourceList();
    });

    const resetResFilters = () => {
      state.resType = "全部";
      state.resQuery = "";
      el.resSearch.value = "";
      renderResourceTypes();
      renderResourceList();
    };
    el.resClearFilter.addEventListener("click", resetResFilters);
    el.resEmptyReset.addEventListener("click", resetResFilters);

    // 本機 file:// 備援資料夾讀取
    el.fallbackFolderInput.addEventListener("change", async (e) => {
      const files = Array.from(e.target.files || []);
      const findFile = (name) => files.find((f) => f.name.toLowerCase() === name);
      const clipsFile = findFile("clips.json");
      const resFile = findFile("resources.json");
      const catsFile = findFile("categories.json");

      if (!clipsFile || !resFile) {
        showToast("選取的資料夾缺少 clips.json 或 resources.json");
        return;
      }

      try {
        const [clipsText, resText, catsText] = await Promise.all([
          clipsFile.text(),
          resFile.text(),
          catsFile ? catsFile.text() : Promise.resolve("")
        ]);
        const clipsData = JSON.parse(clipsText);
        const resData = JSON.parse(resText);
        const catsData = catsText ? JSON.parse(catsText) : null;
        hydrateData(clipsData, resData, catsData);
        showToast("已載入本機 data 資料夾");
      } catch (err) {
        showToast("解析 JSON 失敗：" + err.message);
      }
    });

    window.addEventListener("hashchange", applyHashRoute);
  }

  function hydrateData(clipsRaw, resourcesRaw, categoriesRaw) {
    state.clips = sortClipsNewestFirst(Array.isArray(clipsRaw) ? clipsRaw : []);
    state.resources = sortResourcesNewestFirst(Array.isArray(resourcesRaw) ? resourcesRaw : []);
    state.categories =
      categoriesRaw && Array.isArray(categoriesRaw.categories) ? categoriesRaw.categories : [];
    renderAll();
    applyHashRoute();
  }

  async function loadJson(path, optional) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) {
      if (optional) return null;
      throw new Error(`無法讀取 ${path}（HTTP ${res.status}）`);
    }
    return res.json();
  }

  async function init() {
    cacheDom();
    bindEvents();

    try {
      const [clipsData, resourcesData, categoriesData] = await Promise.all([
        loadJson(`${DATA_DIR}/clips.json`, false),
        loadJson(`${DATA_DIR}/resources.json`, false),
        loadJson(`${DATA_DIR}/categories.json`, true)
      ]);
      hydrateData(clipsData, resourcesData, categoriesData);
    } catch (err) {
      el.loadingState.hidden = true;
      el.errorState.hidden = false;
      if (window.location.protocol === "file:") {
        el.errorMessage.innerHTML =
          "你是直接雙擊開啟 <code>index.html</code>（<code>file://</code>），瀏覽器安全性限制會擋住自動讀取 <code>data/*.json</code>。請用下面任一方式開啟：";
      } else {
        el.errorMessage.textContent = `載入資料時發生錯誤：${err.message}`;
      }
    }
  }


  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("motion-theme", next); } catch (e) {}
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    const dark = next === "dark";
    btn.setAttribute("aria-pressed", dark ? "true" : "false");
    btn.setAttribute("aria-label", dark ? "切換淺色模式" : "切換深色模式");
    const icon = btn.querySelector(".theme-toggle-icon");
    const label = btn.querySelector(".theme-toggle-label");
    if (icon) icon.textContent = dark ? "☀" : "☾";
    if (label) label.textContent = dark ? "淺色" : "深色";
  }

  function bindThemeToggle() {
    applyTheme(currentTheme());
    const btn = document.getElementById("theme-toggle");
    if (!btn) return;
    btn.addEventListener("click", () => {
      applyTheme(currentTheme() === "dark" ? "light" : "dark");
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    bindThemeToggle();
    init();
  });
})();
