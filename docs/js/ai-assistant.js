(() => {
  let MODEL_ID = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";
  const HISTORY_KEY = "yc_oldage_webllm_chat_v1";
  const MAX_HISTORY = 12;
  let engine = null, loading = false, history = [];
  try { history = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch (_) {}
  const $ = id => document.getElementById(id);
  const status = message => { $("aiStatus").textContent = message; };
  const saveHistory = () => { history = history.slice(-MAX_HISTORY); try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (_) {} };
  const addMessage = (text, role, save = true) => {
    const item = document.createElement("div"); item.className = "chat-msg " + (role === "user" ? "user" : "bot"); item.textContent = text;
    $("chatLog").appendChild(item); $("chatLog").scrollTop = $("chatLog").scrollHeight;
    if (save) { history.push({role, content:text}); saveHistory(); } return item;
  };
  history.forEach(m => { const item=document.createElement("div");item.className="chat-msg "+(m.role==="user"?"user":"bot");item.textContent=m.content;$("chatLog").appendChild(item); });
  $("chatLog").scrollTop=$("chatLog").scrollHeight;
  const val=v=>v===null||v===undefined||v===""?null:Number(v);
  const fmt=(v,d=2)=>val(v)===null||!Number.isFinite(val(v))?"미공표":val(v).toLocaleString("ko-KR",{maximumFractionDigits:d});
  const aliases=[["11",["서울","서울특별시"]],["26",["부산","부산광역시"]],["27",["대구","대구광역시"]],["28",["인천","인천광역시"]],["29",["광주","광주광역시"]],["30",["대전","대전광역시"]],["31",["울산","울산광역시"]],["36",["세종","세종특별자치시"]],["41",["경기","경기도"]],["43",["충북","충청북도"]],["44",["충남","충청남도"]],["46",["전남","전라남도"]],["47",["경북","경상북도"]],["48",["경남","경상남도"]],["50",["제주","제주특별자치도"]],["51",["강원","강원특별자치도"]],["52",["전북","전북특별자치도"]]];
  const pct=(rows,key,invert)=>{const vals=rows.map(r=>val(r[key])).filter(Number.isFinite).sort((a,b)=>a-b);return v=>{if(!Number.isFinite(v)||!vals.length)return null;let lo=0,hi=vals.length;while(lo<hi){const mid=(lo+hi)>>1;if(vals[mid]<=v)lo=mid+1;else hi=mid;}const p=vals.length<=1?.5:(lo-1)/(vals.length-1);return invert?1-p:p;};};
  function evidence(question){
    const recent=history.slice(-5).map(m=>m.content).join(" ");
    const q=(recent+" "+question).toLowerCase();
    const ym=q.match(/20(?:1[6-9]|2[0-5])/g), year=ym?Number(ym[ym.length-1]):Number($("year").value||2025);
    let rows=allRows.filter(r=>Number(r.year)===year);
    const prov=aliases.find(([,a])=>a.some(x=>q.includes(x)));
    if(prov)rows=rows.filter(r=>String(r.region_prefix)===prov[0]);
    const names=[...new Set(allRows.map(r=>String(r.region_name)))].filter(n=>n.length>=2&&q.includes(n.toLowerCase()));
    const chosen=names.length?allRows.filter(r=>names.includes(String(r.region_name))&&(!prov||String(r.region_prefix)===prov[0])):[];
    const lines=["기준 연도: "+year+"년. 자료는 배포된 시군구 CSV에서 조회함.","결측 또는 미공표는 0이 아님.","의료기관 지표=고령인구 1만 명당 의료기관 수, 병상 지표=인구 1천 명당 병상 수."];
    const metrics=[["고령화율","elderly_ratio_pct","%"],["의료기관","institutions_per_10000_elderly","개"],["병상","beds_per_1000","개"],["총 병상","total_beds","개"],["전체 인구","total_population","명"],["65세 이상 인구","elderly_population","명"]];
    if(chosen.length){
      lines.push("질문에 언급된 지역의 연도별 실제 자료:");
      chosen.sort((a,b)=>Number(a.year)-Number(b.year)).slice(-35).forEach(r=>lines.push(provinceOf(r)+" "+r.region_name+" "+r.year+"년 | 고령화율 "+fmt(r.elderly_ratio_pct)+"% | 기관/1만 노인 "+fmt(r.institutions_per_10000_elderly)+" | 병상/천 명 "+fmt(r.beds_per_1000)+" | 총 병상 "+fmt(r.total_beds)+" | 인구 "+fmt(r.total_population,0)+" | 65세 이상 "+fmt(r.elderly_population,0)));
    } else {
      const metric=metrics.find(([label,key])=>key==="elderly_ratio_pct"?/고령화|고령인구 비율|노인 비율/.test(q):key==="institutions_per_10000_elderly"?/의료기관|의료 시설|기관 수/.test(q):key==="beds_per_1000"?/병상/.test(q)&&!/총 병상/.test(q):key==="total_beds"?/총 병상/.test(q):key==="total_population"?/전체 인구|인구 수/.test(q):/65세 이상 인구|고령 인구 수/.test(q));
      if(metric){
        const low=/낮|부족|취약|하위|적은/.test(q), valid=rows.filter(r=>Number.isFinite(val(r[metric[1]])));
        valid.sort((a,b)=>low?Number(a[metric[1]])-Number(b[metric[1]]):Number(b[metric[1]])-Number(a[metric[1]]));
        lines.push((prov?prov[1][0]:"전국")+" "+year+"년 "+metric[0]+" "+(low?"낮은":"높은")+" 순 12개:");
        valid.slice(0,12).forEach((r,i)=>lines.push((i+1)+". "+provinceOf(r)+" "+r.region_name+" — "+metric[0]+" "+fmt(r[metric[1]])+metric[2]+" | 고령화 "+fmt(r.elderly_ratio_pct)+"% | 기관/1만 노인 "+fmt(r.institutions_per_10000_elderly)+" | 병상/천 명 "+fmt(r.beds_per_1000)));
      } else {
        const valid=rows.map(r=>val(r.elderly_ratio_pct)).filter(Number.isFinite);
        lines.push("분석 범위 "+(prov?prov[1][0]:"전국")+" "+year+"년: "+rows.length+"개 지역, 평균 고령화율 "+fmt(valid.length?valid.reduce((a,b)=>a+b,0)/valid.length:null)+"%.");
      }
    }
    if(/취약|불균형|종합/.test(q)){
      const complete=rows.filter(r=>["elderly_ratio_pct","institutions_per_10000_elderly","beds_per_1000"].every(k=>Number.isFinite(val(r[k]))));
      if(complete.length){const e=pct(complete,"elderly_ratio_pct",false),h=pct(complete,"institutions_per_10000_elderly",true),b=pct(complete,"beds_per_1000",true);
        lines.push("종합 취약 후보 점수: 고령화율 40%, 의료기관 공급 30%, 병상 공급 30% 백분위 가중합. 탐색 지표이지 의료 접근성 확정판정이나 인과관계가 아님.");
        complete.map(r=>({r,s:100*(.4*e(val(r.elderly_ratio_pct))+.3*h(val(r.institutions_per_10000_elderly))+.3*b(val(r.beds_per_1000)))})).sort((a,b)=>b.s-a.s).slice(0,10).forEach((x,i)=>lines.push((i+1)+". "+provinceOf(x.r)+" "+x.r.region_name+" — "+fmt(x.s,1)+"점; 고령화 "+fmt(x.r.elderly_ratio_pct)+"%; 기관 "+fmt(x.r.institutions_per_10000_elderly)+"; 병상 "+fmt(x.r.beds_per_1000)));
      }
    }
    return lines.join("\n");
  }
  
  const CHAT_KEY = "yc_oldage_simple_chat_v1";
  try { history = JSON.parse(localStorage.getItem(CHAT_KEY) || "[]"); } catch (_) { history = []; }
  function saveChat(){history=history.slice(-20);try{localStorage.setItem(CHAT_KEY,JSON.stringify(history));}catch(_){}}
  function renderHistory(){
    $("chatLog").innerHTML="";
    history.forEach(m=>{const el=document.createElement("div");el.className="chat-msg "+(m.role==="user"?"user":"bot");el.textContent=m.content;$("chatLog").appendChild(el);});
    if(!history.length){const welcome=document.createElement("div");welcome.className="chat-msg bot";welcome.textContent="안녕! 지역별 고령화와 의료 인프라 통계를 함께 살펴보자. 궁금한 내용을 편하게 물어봐.";$("chatLog").appendChild(welcome);}
    $("chatLog").scrollTop=$("chatLog").scrollHeight;
  }
  function reply(q){
    const t=q.toLowerCase().trim();
    if(/^(안녕|안녕하세요|하이|hello|hi)/.test(t))return "안녕! 😊 지역별 고령화와 의료 인프라 통계를 같이 살펴보자. 궁금한 지역이나 지표를 편하게 물어봐.";
    if(/고마워|감사/.test(t))return "천만에! 다른 지역이나 지표도 궁금하면 이어서 물어봐.";
    if(/무엇을|뭘|어떤 질문|도움|사용법/.test(t))return "지역과 연도를 함께 말해주면 더 정확하게 찾아볼 수 있어. 예를 들면 ‘2025년 부산 고령화율 상위 지역’, ‘전국 병상 공급이 낮은 지역’, ‘강남구의 최근 변화’처럼 질문해 줘.";
    if(/왜|이유|원인|해석|의미/.test(t))return "이 결과는 고령화율, 고령인구 1만 명당 의료기관 수, 인구 1천 명당 병상 수를 함께 살펴보는 방식이야. 고령화율이 높고 의료기관·병상 공급 지표가 낮으면 의료 인프라 취약 후보로 볼 수 있어. 다만 이 점수는 탐색용 지표라 실제 의료 접근성이나 원인을 확정하는 것은 아니야. 어떤 지역의 결과를 말하는지 알려주면 해당 수치를 기준으로 더 구체적으로 설명할게.";
    const raw=evidence(q);
    const lines=raw.split("\n");
    const dataLines=lines.filter(x=>/^\d+\./.test(x));
    const header=lines.filter(x=>/기준 연도:|분석 범위|상위 12개|종합 취약 후보 점수/.test(x));
    if(dataLines.length){
      return "좋아, 저장된 통계에서 확인해 봤어.\n\n"+header.join("\n")+"\n\n"+dataLines.slice(0,10).join("\n")+"\n\n원하면 특정 지역을 골라서 고령화율·의료기관·병상 지표를 더 자세히 비교해 줄게.";
    }
    if(/고령|노인|의료|병상|인구|취약|지역|시군구|통계|비교|분석/.test(t)){
      return "질문을 확인했어.\n\n"+raw+"\n\n특정 지역을 비교하고 싶다면 지역명과 기준연도를 함께 알려줘. 예: ‘2025년 강남구와 서초구를 비교해줘’.";
    }
    return "그 이야기도 좋아! 나는 현재 대시보드에 저장된 고령화·의료 인프라 통계를 중심으로 도와줄 수 있어. 지역, 고령화율, 의료기관, 병상 수 중 궁금한 내용을 편하게 물어봐.";
  }
  function send(q){
    q=q.trim();if(!q)return;
    history.push({role:"user",content:q});
    const answer=reply(q);
    history.push({role:"assistant",content:answer});
    saveChat();renderHistory();$("chatInput").value="";$("chatInput").focus();
  }
  $("chatSend").disabled=false;
  $("chatSend").addEventListener("click",()=>send($("chatInput").value));
  $("chatInput").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();send($("chatInput").value);}});
  document.querySelectorAll(".suggestions button").forEach(b=>b.addEventListener("click",()=>send(b.dataset.q)));
  $("chatClear").addEventListener("click",()=>{history=[];saveChat();renderHistory();});
  renderHistory();

})();
