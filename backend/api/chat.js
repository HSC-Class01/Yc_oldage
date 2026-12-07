const { parse } = require("csv-parse/sync");

const CSV_URL = "https://raw.githubusercontent.com/HSC-Class01/Yc_oldage/main/docs/data/regional_healthcare_indicators_2016_2025.csv";
const MODEL = "gemini-3.8-flash";
let cachedRows = null;
let cachedAt = 0;
async function loadRows(){
  if(cachedRows && Date.now()-cachedAt < 5*60*1000) return cachedRows;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),7000);
  try{
    const response=await fetch(CSV_URL,{signal:controller.signal,cache:"no-store"});
    if(!response.ok) throw new Error("통계 CSV를 불러오지 못했습니다.");
    const parsed=parse((await response.text()).replace(/^\\uFEFF/,""),{columns:true,skip_empty_lines:true,bom:true});
    cachedRows=parsed;cachedAt=Date.now();return parsed;
  } finally {clearTimeout(timer);}
}
const PROVINCES = {"11":"서울특별시","26":"부산광역시","27":"대구광역시","28":"인천광역시","29":"광주광역시","30":"대전광역시","31":"울산광역시","36":"세종특별자치시","41":"경기도","43":"충청북도","44":"충청남도","46":"전라남도","47":"경상북도","48":"경상남도","50":"제주특별자치도","51":"강원특별자치도","52":"전북특별자치도"};
const PROVINCE_CODES = {"서울":"11","부산":"26","대구":"27","인천":"28","광주":"29","대전":"30","울산":"31","세종":"36","경기":"41","충북":"43","충남":"44","전남":"46","경북":"47","경남":"48","제주":"50","강원":"51","전북":"52"};
const METRICS = {
  elderly_ratio_pct:["고령화율","%"],
  institutions_per_10000_elderly:["고령인구 1만 명당 의료기관 수","개"],
  beds_per_1000:["인구 1천 명당 병상 수","개"],
  total_beds:["총 병상 수","개"],
  total_population:["전체 인구","명"],
  elderly_population:["65세 이상 인구","명"],
  "계":["의료기관 총수","개"]
};
const num = v => v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v);
const compact = r => ({
  시도:PROVINCES[String(r.region_prefix)] || String(r.region_prefix),
  시군구:r.region_name, 연도:Number(r.year),
  전체인구:num(r.total_population), "65세이상인구":num(r.elderly_population),
  고령화율_pct:num(r.elderly_ratio_pct), 의료기관_총수:num(r["계"]),
  고령인구1만명당_의료기관:num(r.institutions_per_10000_elderly),
  총병상수:num(r.total_beds), 인구천명당_병상:num(r.beds_per_1000),
  기관자료공표:String(r.data_coverage).toLowerCase()==="true",
  병상자료공표:String(r.beds_coverage).toLowerCase()==="true"
});
function buildContext(rows, history) {
  const text = history.map(m=>m.content).join("\n");
  const years = [...text.matchAll(/20(?:1[6-9]|2[0-5])/g)].map(x=>x[0]);
  const year = years.at(-1) || "2025";
  let selected = rows.filter(r=>String(r.year)===year);
  const prov = Object.keys(PROVINCE_CODES).find(p=>text.includes(p));
  if(prov) selected=selected.filter(r=>String(r.region_prefix)===PROVINCE_CODES[prov]);
  const distinct=[...new Set(selected.map(r=>String(r.region_name)))].sort((a,b)=>b.length-a.length);
  const found=distinct.filter(n=>text.includes(n) && !distinct.some(other=>other!==n && other.includes(n)));
  if(found.length){
    const exact=found.flatMap(n=>selected.filter(r=>String(r.region_name)===n));
    if(exact.length>found.length && !prov) return {year,error:"동일한 시군구 이름이 여러 시도에 있습니다. 시도명을 함께 알려주세요."};
    selected=exact;
  } else {
    const q=text;
    const metric=/병상/.test(q)&&/총|전체/.test(q)?"total_beds":/병상/.test(q)?"beds_per_1000":/의료기관|요양기관|기관 수/.test(q)?"institutions_per_10000_elderly":/65세 이상 인구|고령인구 수/.test(q)?"elderly_population":/전체 인구|총인구/.test(q)?"total_population":"elderly_ratio_pct";
    const lower=/낮|적은|부족|취약|하위|최소/.test(q);
    selected=selected.filter(r=>num(r[metric])!==null).sort((a,b)=>lower?num(a[metric])-num(b[metric]):num(b[metric])-num(a[metric])).slice(0,15);
  }
  return {year,records:selected.slice(0,30).map(compact),note:"결측/미공표 값은 null이며 0이 아닙니다."};
}
module.exports = async function handler(req,res){
  res.setHeader("Access-Control-Allow-Origin","https://hsc-class01.github.io");
  res.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
  res.setHeader("Vary","Origin");
  if(req.method==="OPTIONS") return res.status(204).end();
  if(req.method!=="POST") return res.status(405).json({error:"POST 요청만 지원합니다."});
  if(!process.env.GEMINI_API_KEY) return res.status(503).json({error:"Vercel 환경변수 GEMINI_API_KEY를 먼저 등록해 주세요."});
  try{
    const incoming=Array.isArray(req.body?.messages)?req.body.messages:[];
    const messages=incoming.slice(-14).filter(m=>["user","assistant"].includes(m.role)&&typeof m.content==="string").map(m=>({role:m.role,content:m.content.slice(0,2000)}));
    if(!messages.length||messages.at(-1).role!=="user") return res.status(400).json({error:"질문을 입력해 주세요."});
    const rows=await loadRows();
    const data=buildContext(rows,messages);
    const system="너는 한국 시군구 고령화·의료 인프라 통계를 설명하는 친절하고 자연스러운 한국어 생성형 AI 도우미다. 앞선 대화 맥락을 이어서 답하고 일반적인 인사와 설명도 자연스럽게 처리한다. 통계 수치는 반드시 제공된 JSON 데이터에 있는 값만 사용하며 수치를 지어내지 않는다. null 또는 미공표 값은 0으로 취급하지 말고 자료가 없다고 설명한다. 기준 연도, 지역, 단위와 데이터 한계를 명시한다. 정책 제안은 통계가 직접 증명하는 사실과 구분한다. 취약 점수는 탐색적 지표이지 의료 접근성의 확정적 측정이나 인과관계가 아니다.";
    const contents=messages.map(m=>({role:m.role==="assistant"?"model":"user",parts:[{text:m.content}]}));
    contents.push({role:"user",parts:[{text:"이번 질문에 답할 때 참고할 통계 조회 결과(JSON)입니다. 이전 메시지와 함께 고려하세요. 이 데이터에 없는 숫자는 만들지 마세요.\n"+JSON.stringify(data)}]});
    const endpoint="https://generativelanguage.googleapis.com/v1beta/models/"+MODEL+":generateContent?key="+encodeURIComponent(process.env.GEMINI_API_KEY);
    const payload=JSON.stringify({systemInstruction:{parts:[{text:system}]},contents,generationConfig:{temperature:0.65,maxOutputTokens:1200}});
    let api, result;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),18000);
    try{
      api=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:payload,signal:controller.signal});
      result=await api.json().catch(()=>({}));
    } catch(error){
      if(error.name==="AbortError") return res.status(504).json({error:"AI 응답이 18초 안에 도착하지 않았어요. 잠시 후 다시 질문해 주세요."});
      throw error;
    } finally {clearTimeout(timer);}
    if(!api.ok){
      console.error("Gemini API error",api.status,result?.error?.status||"unknown");
      if(api.status===429||api.status===503||api.status===504)
        return res.status(503).json({error:"현재 AI 사용량이 많아 답변이 지연되고 있어요. 잠시 후 다시 질문해 주세요."});
      if(api.status===401||api.status===403)
        return res.status(502).json({error:"Gemini API 인증에 실패했어요. Vercel의 GEMINI_API_KEY 설정을 확인해야 합니다."});
      return res.status(502).json({error:"AI 답변을 만드는 중 문제가 발생했어요. 잠시 후 다시 시도해 주세요."});
    }
    const answer=(result.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join("").trim();
    if(!answer) throw new Error("AI 답변이 비어 있습니다. 다시 질문해 주세요.");
    return res.status(200).json({answer,model:MODEL,year:data.year});
  }catch(e){console.error(e);return res.status(500).json({error:e.message||"서버 오류"});}
}