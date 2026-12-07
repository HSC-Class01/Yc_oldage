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
  async function loadModel(){
    if(engine||loading)return engine;loading=true;$("aiLoad").disabled=true;$("chatSend").disabled=true;$("aiProgress").style.display="block";status("WebGPU 지원 여부 확인 중…");
    try{
      if(!navigator.gpu)throw new Error("이 브라우저는 WebGPU를 지원하지 않아. 최신 Chrome 또는 Edge에서 하드웨어 가속을 확인해 줘.");
      let adapter=null;
      const adapterAttempts=[
        {powerPreference:"high-performance"},
        {powerPreference:"low-power"},
        {}
      ];
      for(const options of adapterAttempts){
        try{adapter=await navigator.gpu.requestAdapter(options);}catch(_){}
        if(adapter)break;
      }
      if(!adapter){
        throw new Error("Chrome은 WebGPU 기능을 표시하지만 GPU 어댑터를 실제로 열지 못했어. chrome://gpu의 WebGPU 가속 상태와는 별개로 드라이버/브라우저 정책에서 어댑터 요청이 차단됐을 수 있어. Chrome을 완전히 종료한 뒤 다시 열고, 그래도 안 되면 chrome://gpu 화면의 Problems Detected 내용을 확인해야 해.");
      }
      status("GPU 연결 확인 완료 · "+(adapter.info?.description||"GPU adapter")+" · AI 모델 준비 중…");
      MODEL_ID=adapter.features&&adapter.features.has("shader-f16")?"Qwen2.5-1.5B-Instruct-q4f16_1-MLC":"Qwen2.5-1.5B-Instruct-q4f32_1-MLC";
      status("WebLLM 라이브러리 불러오는 중…");
      const webllm=await import("https://esm.run/@mlc-ai/web-llm");
      status("한국어 AI 모델 다운로드 및 준비 중… 첫 실행은 시간이 걸려.");
      engine=await webllm.CreateMLCEngine(MODEL_ID,{initProgressCallback:p=>{const n=Math.max(0,Math.min(100,Math.round((p.progress||0)*100)));$("aiProgressBar").style.width=n+"%";status(p.text||("AI 모델 준비 중 "+n+"%"));},context_window_size:4096});
      $("aiProgressBar").style.width="100%";status("AI 준비 완료 · 이 브라우저에서 로컬 실행 중");$("aiLoad").textContent="AI 모델 준비 완료";$("chatSend").disabled=false;return engine;
    }catch(e){status("모델 준비 실패: "+(e.message||String(e)));$("aiLoad").disabled=false;$("aiLoad").textContent="다시 모델 불러오기";throw e;}
    finally{loading=false;}
  }
  const systemPrompt=[
    "너는 한국의 시군구 고령화·의료 인프라를 분석하는 한국어 AI 연구 보조자다.",
    "자연스럽고 친근하게 대화하고, 이전 대화의 맥락을 이해해 후속 질문에 답하라. 정해진 템플릿처럼 답하지 말고 질문 의도에 맞춰 설명하라.",
    "제공된 통계 근거에 없는 수치·순위·연도별 사실을 만들지 마라. 수치에는 연도와 단위를 밝히고 근거가 부족하면 부족하다고 말하라.",
    "결측/미공표는 0이 아니다. 의료기관은 고령인구 1만 명당, 병상은 인구 1천 명당 지표다.",
    "종합 취약 점수는 고령화율 40%, 의료기관 30%, 병상 30% 백분위 가중합이며 탐색 지표이지 의료 접근성의 확정 판정이나 인과관계가 아니다.",
    "일반적인 설명 질문에는 일반 지식으로 답하되 프로젝트 통계와 구분하라. 핵심부터 설명하고 과도하게 장황하지 않게 답하라."
  ].join("\n");
  async function send(q){
    q=q.trim();if(!q||loading)return;addMessage(q,"user");$("chatInput").value="";$("chatSend").disabled=true;
    const bubble=addMessage("생각 중…","assistant",false);
    try{
      if(!engine)await loadModel();
      const messages=[{role:"system",content:systemPrompt+"\n\n[통계 근거 데이터]\n"+evidence(q)},...history.slice(-8)];
      bubble.textContent="";
      const stream=await engine.chat.completions.create({messages,temperature:.65,top_p:.9,max_tokens:650,stream:true});
      let answer="";
      for await(const part of stream){answer+=part.choices?.[0]?.delta?.content||"";bubble.textContent=answer||"답변 작성 중…";$("chatLog").scrollTop=$("chatLog").scrollHeight;}
      if(!answer.trim())answer="답변을 만들지 못했어. 질문을 조금 바꿔 다시 시도해 준.";
      bubble.textContent=answer.trim();history.push({role:"assistant",content:answer.trim()});saveHistory();
    }catch(e){bubble.textContent="오류가 발생했어: "+(e.message||String(e));status("오류가 발생했어. AI 모델 상태를 확인해 줘.");}
    finally{$("chatSend").disabled=!engine;$("chatInput").focus();}
  }
  $("aiLoad").addEventListener("click",()=>loadModel().catch(()=>{}));
  $("chatSend").addEventListener("click",()=>send($("chatInput").value));
  $("chatInput").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send($("chatInput").value);}});
  document.querySelectorAll(".suggestions button").forEach(b=>b.addEventListener("click",()=>send(b.dataset.q)));
  $("chatClear").addEventListener("click",()=>{history=[];try{localStorage.removeItem(HISTORY_KEY);}catch(_){};$("chatLog").innerHTML="";addMessage("대화 기록을 초기화했어. 새 질문을 해 줘.","assistant",false);});
  status("AI 모델을 아직 불러오지 않았어. 아래 버튼을 눌러 최초 다운로드를 시작해 줘.");
})();