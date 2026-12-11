// Jable · guoapp 模块 · 作者 TNJKL · v1.2.2
// 修复：分页一直转圈无法加载新内容
// 改用站点官方 AJAX get_block 接口（from=页码），并收紧 hasMore 判断

const SITE = "https://jable.tv";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

// id 禁止出现 /；path 为站内真实路径前缀
const CATS = [
  { id: "latest", name: "最近更新", path: "/latest-updates/", blockId: "list_videos_latest_videos_list", sortBy: "post_date" },
  { id: "hot", name: "热门", path: "/hot/", blockId: "list_videos_common_videos_list", sortBy: "video_viewed" },
  { id: "new", name: "新片", path: "/new-release/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
  { id: "big-tits", name: "巨乳", path: "/categories/big-tits/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
  { id: "mature", name: "熟女", path: "/categories/mature-woman/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
  { id: "stockings", name: "丝袜", path: "/categories/stockings/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
  { id: "cosplay", name: "Cosplay", path: "/categories/cosplay/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
  { id: "uniform", name: "校服", path: "/categories/uniform/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
  { id: "maid", name: "女仆", path: "/categories/maid/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
  { id: "swimsuit", name: "泳装", path: "/categories/swimsuit/", blockId: "list_videos_common_videos_list", sortBy: "post_date" },
];

// 同一分类的备用路径（tags / categories / 英文 slug 差异）
const PATH_ALIASES = {
  latest: ["/latest-updates/", "/latest-updates"],
  hot: ["/hot/", "/hot"],
  new: ["/new-release/", "/new-release/", "/new-releases/"],
  "big-tits": ["/categories/big-tits/", "/tags/big-tits/"],
  mature: ["/categories/mature-woman/", "/tags/mature-woman/", "/categories/mature/"],
  stockings: ["/categories/stockings/", "/tags/stockings/"],
  cosplay: ["/categories/cosplay/", "/tags/Cosplay/", "/tags/cosplay/", "/categories/Cosplay/"],
  uniform: ["/categories/uniform/", "/tags/school-uniform/", "/categories/school-uniform/"],
  maid: ["/categories/maid/", "/tags/maid/"],
  swimsuit: ["/categories/swimsuit/", "/tags/swimsuit/"],
};

function loadState() {
  const st = host.loadState("session") || {};
  return { cookie: typeof st.cookie === "string" ? st.cookie : "" };
}

function saveState(st) {
  host.saveState("session", { cookie: st.cookie || "" });
}

function jarMerge(st, raw) {
  if (!raw) return;
  const lines = Array.isArray(raw) ? raw : String(raw).split(/,(?=\s*[A-Za-z0-9_\-]+=)/);
  const jar = {};
  String(st.cookie || "")
    .split(";")
    .forEach(function (kv) {
      const i = kv.indexOf("=");
      if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
    });
  for (let i = 0; i < lines.length; i++) {
    const m = String(lines[i]).match(/^\s*([A-Za-z0-9_\-]+)=([^;]*)/);
    if (m) jar[m[1]] = m[2];
  }
  st.cookie = Object.keys(jar)
    .map(function (k) {
      return k + "=" + jar[k];
    })
    .join("; ");
}

function headers(st, referer) {
  const h = {
    "User-Agent": UA,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "zh-TW,zh;q=0.9,ja;q=0.8,en;q=0.7",
    Referer: referer || SITE + "/",
    "Cache-Control": "no-cache",
    "X-Requested-With": "XMLHttpRequest",
  };
  if (st.cookie) h.Cookie = st.cookie;
  return h;
}

function isChallenge(body, status) {
  const s = String(body || "");
  if (status === 403 || status === 503) return true;
  return /cf-browser-verification|challenge-platform|Just a moment|Checking your browser|cdn-cgi\/challenge/i.test(
    s
  );
}

function fetchHtml(st, url, soft) {
  const full = /^https?:/i.test(url) ? url : SITE + url;
  let res = null;
  try {
    res = host.fetch({
      url: full,
      method: "GET",
      headers: headers(st, SITE + "/"),
      timeoutMs: 25000,
      anyStatus: true,
      followRedirects: true,
      limit: 8 * 1024 * 1024,
    });
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (soft) return { ok: false, body: "", error: msg };
    throw new Error("连不上 jable.tv：" + msg);
  }
  if (res && res.headers) {
    jarMerge(st, res.headers["set-cookie"] || res.headers["Set-Cookie"] || "");
    saveState(st);
  }
  const body = String((res && res.body) || "");
  const status = res ? res.status : 0;
  if (isChallenge(body, status)) {
    if (soft) return { ok: false, body: body, error: "cloudflare" };
    throw new Error("Jable 被 Cloudflare 拦截，请换能打开 jable.tv 的网络后重试");
  }
  if (status === 404) {
    if (soft) return { ok: false, body: "", error: "404" };
    throw new Error("页面不存在");
  }
  if (status >= 400) {
    if (soft) return { ok: false, body: body, error: "HTTP " + status };
    throw new Error("HTTP " + status);
  }
  if (!body) {
    if (soft) return { ok: false, body: "", error: "empty" };
    throw new Error("返回内容为空");
  }
  return { ok: true, body: body, error: "" };
}

function abs(u) {
  if (!u) return "";
  u = String(u).trim();
  if (u.startsWith("//")) return "https:" + u;
  if (u.startsWith("/")) return SITE + u;
  return u;
}

function stripTags(s) {
  return String(s == null ? "" : s)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function unesc(s) {
  return stripTags(
    String(s == null ? "" : s)
      .replace(/&amp;?/g, "&")
      .replace(/&lt;?/g, "<")
      .replace(/&gt;?/g, ">")
      .replace(/&quot;?/g, '"')
      .replace(/&#0?39;?/g, "'")
  );
}

function catById(id) {
  for (let i = 0; i < CATS.length; i++) {
    if (CATS[i].id === id) return CATS[i];
  }
  return null;
}

// 生成某分类某页的全部候选 URL（优先 AJAX get_block）
function listCandidateUrls(catId, page) {
  page = Math.max(1, Number(page) || 1);
  const cat = catById(catId);
  const urls = [];
  const ts = Date.now();

  // 1) 官方 AJAX 接口（解决分页转圈问题的关键）
  if (cat) {
    const blockId = cat.blockId || "list_videos_common_videos_list";
    const sortBy = cat.sortBy || "post_date";
    const base = cat.path.endsWith("/") ? cat.path : cat.path + "/";
    urls.push(
      base +
        "?mode=async&function=get_block&block_id=" +
        blockId +
        "&sort_by=" +
        sortBy +
        "&from=" +
        page +
        "&_=" +
        ts
    );
  }

  // 2) 备用：其他可能的 block / 静态分页
  const bases = [];
  if (cat) bases.push(cat.path);
  const aliases = PATH_ALIASES[catId] || [];
  for (let i = 0; i < aliases.length; i++) {
    if (bases.indexOf(aliases[i]) < 0) bases.push(aliases[i]);
  }
  if (catId === "latest-updates" && bases.indexOf("/latest-updates/") < 0) {
    bases.push("/latest-updates/");
  }
  if (catId === "new-release" && bases.indexOf("/new-release/") < 0) {
    bases.push("/new-release/");
  }

  for (let i = 0; i < bases.length; i++) {
    let p = bases[i];
    if (!p.startsWith("/")) p = "/" + p;
    if (!p.endsWith("/")) p += "/";
    // AJAX 通用
    urls.push(
      p +
        "?mode=async&function=get_block&block_id=list_videos_common_videos_list&sort_by=post_date&from=" +
        page +
        "&_=" +
        ts
    );
    if (page <= 1) {
      urls.push(p);
    } else {
      urls.push(p + "?page=" + page);
      urls.push(p + page + "/");
      urls.push(p + "page/" + page + "/");
    }
  }
  // 去重
  const seen = {};
  const out = [];
  for (let i = 0; i < urls.length; i++) {
    if (!seen[urls[i]]) {
      seen[urls[i]] = 1;
      out.push(urls[i]);
    }
  }
  return out;
}

function parseList(html) {
  const s = String(html || "");
  const out = [];
  const seen = {};
  // 优先按 video-img-box 切块
  const chunks = s.split(/class=["'][^"']*video-img-box/i);
  for (let i = 1; i < chunks.length; i++) {
    const seg = chunks[i].slice(0, 5000);
    const hm = seg.match(/href=["'](?:https?:\/\/(?:www\.)?jable\.tv)?\/videos\/([a-z0-9\-]+)\//i);
    if (!hm) continue;
    const id = hm[1].toLowerCase();
    if (seen[id]) continue;
    const tm =
      seg.match(/<h6[^>]*class=["'][^"']*title[^"']*["'][^>]*>[\s\S]{0,200}?<a[^>]*>([\s\S]{1,400}?)<\/a>/i) ||
      seg.match(/<a[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]{1,400}?)<\/a>/i) ||
      seg.match(/<h6[^>]*>([\s\S]{1,400}?)<\/h6>/i) ||
      seg.match(/class=["'][^"']*title[^"']*["'][^>]*>[\s\S]{0,80}?<a[^>]*>([\s\S]{1,400}?)<\/a>/i);
    const title = unesc(tm ? tm[1] : "");
    if (!title) continue;
    const cm =
      seg.match(/data-src=["']([^"']+)["']/i) ||
      seg.match(/data-original=["']([^"']+)["']/i) ||
      seg.match(/<img[^>]+src=["']([^"']+)["']/i);
    const dm = seg.match(/<span[^>]*class=["'][^"']*label[^"']*["'][^>]*>([0-9:]{4,10})<\/span>/i);
    seen[id] = 1;
    const cover = abs(cm ? cm[1] : "");
    out.push({
      id: host.dramaId(id),
      source: host.source,
      sourceId: id,
      title: title,
      name: title,
      cover: cover,
      coverUrl: cover,
      remarks: dm ? dm[1] : "",
      channelName: "Jable · TNJKL",
      totalEpisode: 1,
      episodeCount: 1,
    });
  }
  // 兜底：仅链接
  if (!out.length) {
    const re = /href=["'](?:https?:\/\/(?:www\.)?jable\.tv)?\/videos\/([a-z0-9\-]+)\//gi;
    let m;
    while ((m = re.exec(s))) {
      const id = m[1].toLowerCase();
      if (seen[id]) continue;
      seen[id] = 1;
      out.push({
        id: host.dramaId(id),
        source: host.source,
        sourceId: id,
        title: id,
        name: id,
        cover: "",
        coverUrl: "",
        channelName: "Jable · TNJKL",
        totalEpisode: 1,
        episodeCount: 1,
      });
      if (out.length >= 40) break;
    }
  }
  return out;
}

// 更严格的 hasMore：优先看分页链接，其次看数量（站点通常一页 24 条左右）
function hasNext(html, page, count) {
  const s = String(html || "");
  // 明确的下一页指示
  if (new RegExp("[?&](?:amp;)?from=" + (page + 1) + "(?![0-9])").test(s)) return true;
  if (new RegExp("[?&](?:amp;)?page=" + (page + 1) + "(?![0-9])").test(s)) return true;
  if (new RegExp("/" + (page + 1) + "/[\"'\\s?]").test(s)) return true;
  if (/rel=["']next["']/i.test(s)) return true;
  if (/class=["'][^"']*page-item[^"']*["'][^>]*>[\s\S]{0,80}?next|下一页|&raquo;|&gt;/i.test(s)) return true;
  // 数量判断：只有接近满页才认为还有下一页（避免空页/最后一页继续转圈）
  if (count >= 20) return true;
  return false;
}

function detailInfo(html) {
  const s = String(html || "");
  let title = unesc((s.match(/property=["']og:title["'][^>]*content=["']([^"']*)["']/i) || [])[1] || "");
  if (!title) {
    title = unesc((s.match(/content=["']([^"']*)["'][^>]*property=["']og:title["']/i) || [])[1] || "");
  }
  if (!title) {
    title = unesc((s.match(/<h1[^>]*>([\s\S]{1,300}?)<\/h1>/i) || [])[1] || "");
  }
  let cover = abs((s.match(/property=["']og:image["'][^>]*content=["']([^"']*)["']/i) || [])[1] || "");
  if (!cover) {
    cover = abs((s.match(/content=["']([^"']*)["'][^>]*property=["']og:image["']/i) || [])[1] || "");
  }
  return { title: title, cover: cover };
}

function pickStream(html) {
  const s = String(html || "");
  let m = s.match(/hlsUrl\s*=\s*['"]([^'"]+)['"]/i);
  if (m) return abs(m[1].replace(/\\\//g, "/").replace(/&amp;/g, "&"));
  m = s.match(/(https?:\/\/[a-z0-9.\-]*mushroomtrack\.com\/hls\/[^'"\s<>\\]+\.m3u8[^'"\s<>\\]*)/i);
  if (m) return abs(m[1].replace(/\\\//g, "/").replace(/&amp;/g, "&"));
  m = s.match(/(https?:\/\/[^'"\s<>]+\/[^'"\s<>]*\.m3u8[^'"\s<>]*)/i);
  return m ? abs(m[1]) : "";
}

function fetchListPage(st, catId, page) {
  const urls = listCandidateUrls(catId, page);
  for (let i = 0; i < urls.length; i++) {
    const r = fetchHtml(st, urls[i], true);
    if (!r.ok) continue;
    const items = parseList(r.body);
    if (items.length > 0) {
      return { items: items, html: r.body };
    }
  }
  return { items: [], html: "" };
}

function validCategory(category) {
  if (!category || category === "" || category === "home" || category === "all") return true;
  const id = String(category);
  if (catById(id)) return true;
  // 兼容旧版带斜杠 id
  if (id === "latest-updates" || id === "new-release") return true;
  if (id.indexOf("tags/") === 0 || id.indexOf("categories/") === 0) return true;
  return false;
}

function categories() {
  return CATS.map(function (c) {
    return { id: c.id, name: c.name };
  });
}

function normalizeCatId(category) {
  let id = String(category || "latest");
  if (id === "" || id === "home" || id === "all") return "latest";
  if (id === "latest-updates") return "latest";
  if (id === "new-release" || id === "new-releases") return "new";
  if (id === "tags/big-tits" || id === "categories/big-tits") return "big-tits";
  if (id === "tags/mature-woman" || id === "categories/mature-woman") return "mature";
  if (id === "tags/stockings" || id === "categories/stockings") return "stockings";
  if (id === "tags/Cosplay" || id === "tags/cosplay" || id === "categories/cosplay") return "cosplay";
  if (id === "tags/school-uniform" || id === "categories/uniform") return "uniform";
  if (id === "tags/maid" || id === "categories/maid") return "maid";
  if (id === "tags/swimsuit" || id === "categories/swimsuit") return "swimsuit";
  return id;
}

function catalogPage(page, category) {
  const st = loadState();
  page = Math.max(1, Number(page) || 1);
  const id = normalizeCatId(category);
  const got = fetchListPage(st, id, page);
  // 关键修复：空结果直接判定没有更多，避免无限转圈
  const hasMore = got.items.length > 0 && hasNext(got.html, page, got.items.length);
  return {
    items: got.items,
    hasMore: hasMore,
  };
}

function search(page, query) {
  const st = loadState();
  page = Math.max(1, Number(page) || 1);
  const kw = String(query || "").trim();
  if (!kw) return { items: [], hasMore: false };
  const enc = encodeURIComponent(kw).replace(/%20/g, "+");
  const ts = Date.now();
  // 优先 AJAX 搜索接口
  const candidates = [
    "/search/" + enc + "/?mode=async&function=get_block&block_id=list_videos_videos_list_search_result&q=" + enc + "&sort_by=&from=" + page + "&_=" + ts,
    "/search/" + enc + "/?mode=async&function=get_block&block_id=list_videos_common_videos_list&q=" + enc + "&from=" + page + "&_=" + ts,
    "/search/" + enc + "/" + (page > 1 ? "?page=" + page : ""),
    "/search/" + enc + "/" + (page > 1 ? page + "/" : ""),
    "/search/" + enc + (page > 1 ? "/?page=" + page : "/"),
  ];
  for (let i = 0; i < candidates.length; i++) {
    const r = fetchHtml(st, candidates[i], true);
    if (!r.ok) continue;
    const items = parseList(r.body);
    if (items.length) {
      return { items: items, hasMore: hasNext(r.body, page, items.length) };
    }
  }
  return { items: [], hasMore: false };
}

function detail(sourceId) {
  const st = loadState();
  const vid = String(sourceId || "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/^videos\//, "")
    .toLowerCase();
  if (!/^[a-z0-9][a-z0-9\-]{0,79}$/.test(vid)) {
    throw new Error("无效的影片 ID");
  }
  const pageUrl = SITE + "/videos/" + vid + "/";
  const r = fetchHtml(st, "/videos/" + vid + "/", false);
  const info = detailInfo(r.body);
  const hls = pickStream(r.body);
  return {
    drama: {
      id: host.dramaId(vid),
      source: host.source,
      sourceId: vid,
      title: info.title || vid,
      name: info.title || vid,
      cover: info.cover,
      coverUrl: info.cover,
      intro: "",
      desc: "",
      channelName: "Jable · TNJKL",
      totalEpisode: 1,
      episodeCount: 1,
    },
    chapters: [
      {
        id: host.chapterId(vid, "1"),
        source: host.source,
        title: "正片",
        name: "正片",
        currentEpisode: 1,
        episode: 1,
        videoUrl: hls ? "jable://" + vid : vid + "|nosource",
        referer: pageUrl,
        pageUrl: pageUrl,
      },
    ],
  };
}

function resolveMedia(task) {
  const st = loadState();
  const prefix = host.source + ":";
  let vid = "";
  if (task && task.dramaId && String(task.dramaId).indexOf(prefix) === 0) {
    vid = String(task.dramaId).slice(prefix.length).trim();
  }
  if (!vid && task && task.chapter && task.chapter.videoUrl) {
    const vu = String(task.chapter.videoUrl);
    if (vu.indexOf("jable://") === 0) vid = vu.slice("jable://".length);
    else {
      const bar = vu.indexOf("|");
      vid = bar > 0 ? vu.slice(0, bar) : vu;
    }
  }
  vid = String(vid || "")
    .replace(/^\/+|\/+$/g, "")
    .replace(/^videos\//, "")
    .toLowerCase();
  if (!vid) throw new Error("播放信息无效，请返回详情重试");
  if (task && task.chapter && String(task.chapter.videoUrl || "").indexOf("|nosource") >= 0) {
    throw new Error("该条目没有可用片源");
  }
  const r = fetchHtml(st, "/videos/" + vid + "/", false);
  const url = pickStream(r.body);
  if (!url || !/^https?:\/\//i.test(url)) {
    throw new Error("页面里没有找到播放地址（可能被 Cloudflare 拦截或站点改版）");
  }
  return host.prepareWebMedia({ url: url, referer: SITE + "/" }, "Jable");
}

module.exports = {
  validCategory: validCategory,
  categories: categories,
  catalogPage: catalogPage,
  search: search,
  detail: detail,
  resolveMedia: resolveMedia,
};
