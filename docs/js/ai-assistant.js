(() => {
"use strict";
const $=id=>document.getElementById(id), KEY="yc_oldage_simple_chat_v2";
let messages=[];try{messages=JSON.parse(localStorage.getItem(KEY)||"[]");}catch(_){}
const log=$("chatLog"),input=$("chatInput"),sendButton=$("chatSend");if(!log||!input||!sendButton)return;
const provinces={"11":"서울특별시","26":"부산광역시","27":"대구광역시","28":"인천광역시","29":"광주광역시","30":"대전광역시","31":"울산광역시","36":"세종특별자치시","41":"경기도","43":"충청북도","44":"충청남도","46":"전라남도","47":"경상북도","48":"경상남도","50":"제주특별자치도","51":"강원특별자치도","52":"전북특별자치도"};
function save(){try{localStorage.setItem(KEY,JSON.stringify(messages.slice(-30)));}catch(_){}}
function render(){log.replaceChildren();if(!messages.length){const w=document.createElement("div");w.className="chat-msg bot";w.textContent="안녕! 지역별 고령화와 의료 인프라 통계를 함께 살펴보자. 궁금한 내용을 편하게 물어봐.";log.appendChild(w);}messages.forEach(m=>{const e=document.createElement("div");e.className="chat-msg "+(m.role==="user"?"user":"bot");e.textContent=m.content;log.appendChild(e);});log.scrollTop=log.scrollHeight;}
function fmt(v,d=2){if(v===null||v===undefined||v==="")return "미공표";const n=Number(v);return Number.isFinite(n)?n.toLocaleString("ko-KR",{maximumFractionDigits:d}):"미공표";}
function answer(q){
const year=(q.match(/20(?:1[6-9]|2[0-5])/)||[])[0]||$("year")?.value||"2025";
let rows=allRows.filter(r=>String(r.year)===String(year));
const short={"11":"서울","26":"부산","27":"대구","28":"인천","29":"광주","30":"대전","31":"울산","36":"세종","41":"경기","43":"충북","44":"충남","46":"전남","47":"경북","48":"경남","50":"제주","51":"강원","52":"전북"};
const p=Object.keys(short).find(k=>q.includes(short[k])||q.includes(provinces[k]));if(p)rows=rows.filter(r=>String(r.region_prefix)===p);
const names=[...new Set(rows.map(r=>String(r.region_name)))].filter(n=>n.length>1&&q.includes(n));
const chosen=names.length?rows.filter(r=>names.includes(String(r.region_name))):[];
const metric=/병상/.test(q)?["병상 수","beds_per_1000","개/인구 1천 명"]:/의료기관|기관 수/.test(q)?["의료기관 수","institutions_per_10000_elderly","개/고령인구 1만 명"]:/전체 인구|인구 수/.test(q)?["전체 인구","total_population","명"]:/65세 이상 인구|고령인구 수/.test(q)?["65세 이상 인구","elderly_population","명"]:["고령화율","elderly_ratio_pct","%"];
const low=/낮|적은|부족|취약|하위/.test(q), val=r=>r[metric[1]]===""||r[metric[1]]==null?null:Number(r[metric[1]]);
const valid=rows.filter(r=>Number.isFinite(val(r))).sort((a,b)=>low?val(a)-val(b):val(b)-val(a)), data=chosen.length?chosen.filter(r=>Number.isFinite(val(r))):valid.slice(0,8);
if(!rows.length)return year+"년 통계 데이터가 아직 준비되지 않았어.";
if(!data.length)return year+"년 해당 조건에 공개된 통계가 없어. 결측값은 0으로 처리하지 않았어.";
const heading=chosen.length?"요청한 지역의 통계":(p?provinces[p]:"전국")+" "+year+"년 "+metric[0]+" "+(low?"낮은":"높은")+" 지역";
return heading+"\n"+data.slice(0,10).map((r,i)=>(i+1)+". "+(provinces[String(r.region_prefix)]||"")+" "+r.region_name+" — "+fmt(val(r))+" "+metric[2]+" | 고령화율 "+fmt(r.elderly_ratio_pct)+"% | 의료기관/1만 노인 "+fmt(r.institutions_per_10000_elderly)+" | 병상/천 명 "+fmt(r.beds_per_1000)).join("\n")+( /취약|종합|불균형/.test(q)?"\n\n참고: 탐색용 참고자료이며 의료 접근성을 확정하거나 원인을 입증하는 지표는 아니야.":"");
}
function send(){const q=input.value.trim();if(!q)return;messages.push({role:"user",content:q});let a;if(/^(안녕|안녕하세요|반가워|하이)/.test(q))a="안녕! 😊 지역별 고령화·의료 인프라 통계 중 궁금한 걸 편하게 물어봐.";else if(/고마워|감사/.test(q))a="천만에! 다른 지역이나 지표도 이어서 살펴보자.";else if(/도움말|어떻게 질문/.test(q))a="‘2025년 서울 고령화율 상위 지역’, ‘경기도 병상 수가 낮은 지역’, ‘강남구 고령화율’처럼 질문해 줘.";else a=answer(q);messages.push({role:"assistant",content:a});save();render();input.value="";input.focus();}
sendButton.addEventListener("click",send);input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();send();}});$("chatClear")?.addEventListener("click",()=>{messages=[];save();render();});document.querySelectorAll(".suggestions button").forEach(b=>b.addEventListener("click",()=>{input.value=b.dataset.q||b.textContent;send();}));render();
const wait=()=>{if(typeof allRows!=="undefined"&&allRows.length){sendButton.disabled=false;const s=document.querySelector(".ai-status");if(s)s.textContent="통계 데이터 연결 완료 · 편하게 질문해 줘.";return;}sendButton.disabled=true;const s=document.querySelector(".ai-status");if(s)s.textContent="통계 데이터를 불러오는 중…";setTimeout(wait,400);};wait();
})();