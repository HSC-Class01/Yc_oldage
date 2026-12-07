(() => {
"use strict";
const $=id=>document.getElementById(id);
const KEY="yc_oldage_gemini_chat_v1";
const API="https://yc-oldage-gemini.vercel.app/api/chat";
let messages=[];let notice="";try{messages=JSON.parse(localStorage.getItem(KEY)||"[]");}catch(_){}
const log=$("chatLog"),input=$("chatInput"),sendButton=$("chatSend"),status=document.querySelector(".ai-status");
if(!log||!input||!sendButton)return;
sendButton.disabled=false;
sendButton.removeAttribute("disabled");
function save(){try{localStorage.setItem(KEY,JSON.stringify(messages.slice(-24)));}catch(_){}}
function render(){
 log.replaceChildren();
 if(!messages.length){const w=document.createElement("div");w.className="chat-msg bot";w.textContent="안녕! 나는 지역별 고령화·의료 인프라 데이터를 함께 살펴보는 AI 도우미야. 궁금한 내용을 편하게 물어봐.";log.appendChild(w);}
 messages.forEach(m=>{const e=document.createElement("div");e.className="chat-msg "+(m.role==="user"?"user":"bot");e.textContent=m.content;log.appendChild(e);});
 if(notice){const e=document.createElement("div");e.className="chat-msg bot";e.textContent=notice;log.appendChild(e);}
 log.scrollTop=log.scrollHeight;
}
async function send(text){
 const q=(text||input.value).trim();if(!q||sendButton.disabled)return;
 notice="";messages.push({role:"user",content:q});save();render();input.value="";sendButton.disabled=true;
 if(status)status.textContent="Gemini가 통계와 대화 맥락을 확인하고 있어…";
 const pending=document.createElement("div");pending.className="chat-msg bot";pending.textContent="답변을 작성하고 있어…";log.appendChild(pending);log.scrollTop=log.scrollHeight;
 try{
   const response=await fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({messages:messages.slice(-14)})});
   const data=await response.json();
   if(!response.ok)throw new Error(data.error||"AI 서버 요청에 실패했어.");
   messages.push({role:"assistant",content:data.answer});save();
   if(status)status.textContent="Gemini 연결 완료 · 통계 데이터 기반 답변";
 }catch(error){
   notice=error.message==="Failed to fetch"?"서버에 연결하지 못했어. 잠시 후 다시 시도해 줘.":error.message;
   if(status)status.textContent="답변을 받지 못했어. 질문은 보관했으니 다시 시도해 줘.";
 }finally{
   sendButton.disabled=false;render();input.focus();
 }
}
sendButton.addEventListener("click",()=>send());
input.addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();send();}});
$("chatClear")?.addEventListener("click",()=>{messages=[];notice="";save();render();if(status)status.textContent="대화 기록을 초기화했어.";});
document.querySelectorAll(".suggestions button").forEach(b=>b.addEventListener("click",()=>send(b.dataset.q||b.textContent)));
render();
if(status)status.textContent="Gemini AI 연결 준비 완료 · 첫 질문을 입력해 줘.";
})();