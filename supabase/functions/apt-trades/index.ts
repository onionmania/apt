// 국토교통부 아파트 매매 실거래가 중계 함수
// GET ?lawd=41210&months=202601,202602   → { mode, months: { "202601": [[...], ...] }, errors: { ... } }
// 인증키는 Supabase 비밀값 DATA_GO_KR_KEY 에서만 읽고, 응답이나 오류에 절대 담지 않는다.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-region",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};
const BASE = "https://apis.data.go.kr/1613000/";
const OPS: Record<string, string> = {
  dev: "RTMSDataSvcAptTradeDev/getRTMSDataSvcAptTradeDev",
  basic: "RTMSDataSvcAptTrade/getRTMSDataSvcAptTrade",
};
const PAGE = 1000;
let mode = "dev";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
  });

const unesc = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
const tag = (x: string, t: string) => {
  const m = x.match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`));
  return m ? unesc(m[1]).trim() : "";
};

class ApiError extends Error {
  constructor(public code: string) { super(code); }
}

async function call(op: string, key: string, lawd: string, ym: string, page: number) {
  const url = `${BASE}${OPS[op]}?serviceKey=${key}&LAWD_CD=${lawd}&DEAL_YMD=${ym}&pageNo=${page}&numOfRows=${PAGE}`;
  let last = "NETWORK";
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      const t = await r.text();
      const code = tag(t, "resultCode") || tag(t, "returnReasonCode");
      if (r.ok && /^0+$/.test(code)) return t;
      if (r.status === 401 || r.status === 403 || ["20", "30", "31", "32"].includes(code)) {
        throw new ApiError("KEY");
      }
      // 22 = 하루 한도. 429 = 짧은 시간에 몰린 요청이므로 쉬었다가 다시 받는다.
      if (code === "22") throw new ApiError("QUOTA");
      console.log(`upstream status=${r.status} code=${code.slice(0, 6)} ${lawd} ${ym} try=${i + 1}`);
      if (r.status === 429) {
        last = "BUSY";
        await new Promise((s) => setTimeout(s, 700 * 2 ** i + Math.random() * 500));
        continue;
      }
      last = `HTTP_${r.status}_${code.slice(0, 6)}`;
    } catch (e) {
      if (e instanceof ApiError) throw e;
      last = "NETWORK";
    }
    await new Promise((s) => setTimeout(s, 400 * (i + 1)));
  }
  throw new ApiError(last);
}

function parse(t: string) {
  const out: unknown[] = [];
  for (const m of t.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const x = m[1];
    const p = (n: string) => tag(x, n).padStart(2, "0");
    const price = Number(tag(x, "dealAmount").replace(/[^0-9]/g, ""));
    if (!price) continue;
    out.push([
      tag(x, "aptSeq"), tag(x, "aptNm"), tag(x, "umdNm"), tag(x, "jibun"),
      Number(tag(x, "buildYear")) || 0, Number(tag(x, "excluUseAr")),
      `${tag(x, "dealYear")}-${p("dealMonth")}-${p("dealDay")}`,
      price, Number(tag(x, "floor")) || 0,
      tag(x, "cdealType") === "O" ? 1 : 0,
      tag(x, "dealingGbn").includes("직") ? 1 : 0,
    ]);
  }
  return out;
}

async function month(op: string, key: string, lawd: string, ym: string) {
  const first = await call(op, key, lawd, ym, 1);
  const rows = parse(first);
  const pages = Math.ceil((Number(tag(first, "totalCount")) || 0) / PAGE);
  for (let p = 2; p <= pages; p++) rows.push(...parse(await call(op, key, lawd, ym, p)));
  return rows;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const raw = (Deno.env.get("DATA_GO_KR_KEY") ?? "").trim();
  if (!raw) return json({ error: "NO_KEY" }, 503);
  const key = raw.includes("%") ? raw : encodeURIComponent(raw);

  const q = new URL(req.url).searchParams;
  const lawd = q.get("lawd") ?? "";
  const months = [...new Set((q.get("months") ?? "").split(",").filter(Boolean))];
  const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7).replace("-", "");
  if (!/^\d{5}$/.test(lawd) || !months.length || months.length > 12 ||
    months.some((m) => !/^20\d{2}(0[1-9]|1[0-2])$/.test(m) || m < "200601" || m > now)) {
    return json({ error: "BAD_REQUEST" }, 400);
  }

  // 상세 API 신청이 안 되어 있으면 기본 API 로 넘어간다.
  const result: Record<string, unknown[]> = {};
  const errors: Record<string, string> = {};
  try {
    result[months[0]] = await month(mode, key, lawd, months[0]);
  } catch (e) {
    if ((e as ApiError).code !== "KEY") return json({ error: (e as ApiError).code }, 502);
    const other = mode === "dev" ? "basic" : "dev";
    try {
      result[months[0]] = await month(other, key, lawd, months[0]);
      mode = other;
    } catch (e2) {
      return json({ error: (e2 as ApiError).code }, 502);
    }
  }

  const op = mode;
  const queue = months.slice(1);
  await Promise.all(Array.from({ length: 2 }, async () => {
    for (let ym = queue.shift(); ym; ym = queue.shift()) {
      try { result[ym] = await month(op, key, lawd, ym); }
      catch (e) { errors[ym] = (e as ApiError).code ?? "UNKNOWN"; }
    }
  }));
  return json({ mode: op, months: result, errors });
});
