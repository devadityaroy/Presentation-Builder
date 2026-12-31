import css from "./editorial.css?inline";
import coverStyles from "./covers.css?inline";
import motion from "./transition.js?raw";

// The only dynamic markup is React-rendered slide DOM. No serialized project,
// provider configuration, source passages or hidden presenter notes.
export function player(p, slides, fonts) {
  const mode = ["none", "guided", "morph", "slide"].includes(
    p.settings.transition,
  )
    ? p.settings.transition
    : "guided";
  const pages = slides
    .map(
      (html, i) =>
        '<template data-motion="' +
        (p.slides[i].motion === "none"
          ? "none"
          : p.slides[i].motion === "restrained"
            ? "restrained"
            : "guided") +
        '">' +
        html +
        "</template>",
    )
    .join("");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:; script-src 'unsafe-inline'; base-uri 'none'">
 <title>AutoDeck presentation</title><style>
 *,:before,:after{box-sizing:border-box;border:0 solid}
 body{margin:0;display:grid;background:#151515;place-items:center;height:100dvh;grid-template-rows:1fr 54px;font:15px/1.5 "Manrope Variable",sans-serif;color:#fff}
 main{width:min(100vw,calc((100dvh - 54px)*16/9))}
 button{cursor:pointer;padding:8px 18px;font:inherit;background:#333;color:#fff;border-radius:30px;margin:0 15px}button:disabled{opacity:.45}
 svg,img{display:block;vertical-align:middle}svg{overflow:hidden}b,strong{font-weight:bolder}
 ${fonts}
 ${css}
 ${coverStyles}
 </style></head><body><main></main><nav><button id="prev">Previous</button><span aria-live="polite"></span><button id="next">Next</button></nav>
 ${pages}
 <script>
 ${motion.replace("export function carry", "function carry")}
 const pages=[...document.querySelectorAll("template")],frame=document.querySelector("main"),fx="${mode}",reduce=matchMedia("(prefers-reduced-motion: reduce)");
 let index=0,stop
 function show(i){
 const old=index; index=Math.max(0,Math.min(pages.length-1,i))
 if(old===index&&frame.children.length)return
 stop?.()
 const jump=()=>{
   frame.replaceChildren(pages[index].content.cloneNode(true))
   if(!reduce.matches&&pages[index].dataset.motion!=="none")frame.firstElementChild.classList.add("ed-live")
   document.querySelector("nav span").textContent=(index+1)+" / "+pages.length
   document.getElementById("prev").disabled=index===0
   document.getElementById("next").disabled=index===pages.length-1
 }
 if(old===index||reduce.matches||fx==="none"||[old,index].some(i=>pages[i].dataset.motion==="none"))jump()
 else if(fx==="slide"){jump();frame.firstElementChild.animate([{opacity:0,transform:"translateX("+Math.sign(index-old)*7+"%)"},{opacity:1,transform:"none"}],{duration:420})}
 else stop=carry(frame,jump,Math.sign(index-old),pages[index].dataset.motion==="restrained")
 }
 document.getElementById("prev").onclick=()=>show(index-1)
 document.getElementById("next").onclick=()=>show(index+1)
 onkeydown=e=>{
 if(e.key==="Home")show(0)
 if(e.key==="End")show(pages.length-1)
 if(["ArrowRight","ArrowLeft"," "].includes(e.key)){e.preventDefault();show(index+(e.key==="ArrowLeft"?-1:1))}
 }
 show(0)
 </script></body></html>`;
}
